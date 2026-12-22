<?php
// api/teams.php
// GET list current user's teams (with eligible friends) and friends' joinable teams.
// POST/DELETE create teams, add accepted friends, join by teamId or inviteCode, leave/remove, delete.

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ApiHelpers.php';

function buildTeamPayload(PDO $db, int $teamId, int $currentUserId, array $acceptedFriendIds, array $acceptedUsersById): ?array {
    $stmtTeam = $db->prepare('SELECT * FROM teams WHERE id = :id LIMIT 1');
    $stmtTeam->execute([':id' => $teamId]);
    $teamRow = $stmtTeam->fetch();
    if (!$teamRow) {
        return null;
    }

    $stmtMembers = $db->prepare(
        "SELECT tm.role, tm.status, tm.joined_at, u.*
         FROM team_members tm
         JOIN users u ON u.id = tm.user_id
         WHERE tm.team_id = :tid AND tm.status = 'joined'
         ORDER BY CASE WHEN tm.role = 'captain' THEN 0 ELSE 1 END, u.names ASC"
    );
    $stmtMembers->execute([':tid' => $teamId]);
    $memberRows = $stmtMembers->fetchAll();

    $members = [];
    $memberIds = [];
    $teamAverage = 0.0;
    $teamHandicap = 0;
    $captain = null;
    $isJoined = false;
    $isCaptain = false;

    foreach ($memberRows as $mRow) {
        $u = formatUserPublic($mRow, false);
        $u['role'] = (string)$mRow['role'];
        $u['memberStatus'] = (string)$mRow['status'];
        $members[] = $u;
        $memberIds[] = $u['id'];
        $teamAverage += (float)$u['average'];
        $teamHandicap += (int)$u['handicap'];
        if ($mRow['role'] === 'captain' && $captain === null) {
            $captain = $u;
        }
        if ($u['id'] === $currentUserId) {
            $isJoined = true;
            if ($mRow['role'] === 'captain') {
                $isCaptain = true;
            }
        }
    }

    $eligibleFriends = [];
    if ($isJoined) {
        foreach ($acceptedFriendIds as $fid) {
            if (!in_array($fid, $memberIds, true) && isset($acceptedUsersById[$fid])) {
                $eligibleFriends[] = $acceptedUsersById[$fid];
            }
        }
    }

    $teamAverage = round($teamAverage, 1);
    return [
        'id' => (int)$teamRow['id'],
        'name' => (string)$teamRow['name'],
        'tagline' => (string)($teamRow['tagline'] ?? ''),
        'inviteCode' => (string)$teamRow['invite_code'],
        'creatorId' => (int)$teamRow['creator_id'],
        'isCaptain' => $isCaptain,
        'isJoined' => $isJoined,
        'captain' => $captain,
        'memberCount' => count($members),
        'teamAverage' => $teamAverage,
        'teamHandicap' => $teamHandicap,
        'teamCombined' => (int)round($teamAverage + $teamHandicap),
        'members' => $members,
        'eligibleFriends' => $eligibleFriends
    ];
}

function getAcceptedUsersMap(PDO $db, int $currentUserId): array {
    $ids = getAcceptedFriendIds($db, $currentUserId);
    $map = [];
    if (empty($ids)) {
        return [$ids, $map];
    }
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $db->prepare("SELECT * FROM users WHERE id IN ($placeholders) ORDER BY names ASC");
    $stmt->execute($ids);
    foreach ($stmt->fetchAll() as $row) {
        $u = formatUserPublic($row, false);
        $map[$u['id']] = $u;
    }
    return [array_keys($map), $map];
}

function listTeamsForUser(PDO $db, int $currentUserId): array {
    [$acceptedIds, $acceptedMap] = getAcceptedUsersMap($db, $currentUserId);

    $stmtAll = $db->query('SELECT id FROM teams ORDER BY created_at DESC, id DESC');
    $teamIds = array_map('intval', $stmtAll->fetchAll(PDO::FETCH_COLUMN));

    $stmtInv = $db->prepare("SELECT team_id FROM team_members WHERE user_id = :u AND status = 'invited'");
    $stmtInv->execute([':u' => $currentUserId]);
    $invitedTeamIds = array_map('intval', $stmtInv->fetchAll(PDO::FETCH_COLUMN));

    $myTeams = [];
    $friendTeams = [];

    foreach ($teamIds as $tid) {
        $team = buildTeamPayload($db, $tid, $currentUserId, $acceptedIds, $acceptedMap);
        if (!$team) continue;

        if ($team['isJoined']) {
            $myTeams[] = $team;
            continue;
        }

        $hasFriend = false;
        foreach ($team['members'] as $m) {
            if (in_array($m['id'], $acceptedIds, true)) {
                $hasFriend = true;
                break;
            }
        }
        if (!$hasFriend && in_array($team['creatorId'], $acceptedIds, true)) {
            $hasFriend = true;
        }
        if ($hasFriend || in_array($tid, $invitedTeamIds, true)) {
            $friendTeams[] = $team;
        }
    }

    return [
        'ok' => true,
        'myTeams' => $myTeams,
        'friendTeams' => $friendTeams,
        'acceptedFriends' => array_values($acceptedMap)
    ];
}

try {
    $db = Database::getInstance()->getConnection();
    $currentUserId = getCurrentUserId($db);
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

    if ($method === 'GET') {
        sendJson(listTeamsForUser($db, $currentUserId));
    }

    $body = readJsonBody();
    if ($method === 'DELETE' && empty($body) && !empty($_GET)) {
        $body = $_GET;
    }

    $action = strtolower(trim((string)($body['action'] ?? ($method === 'DELETE' ? 'remove_member' : 'create'))));

    [$acceptedIds, $acceptedMap] = getAcceptedUsersMap($db, $currentUserId);

    if ($action === 'create') {
        $name = trim((string)($body['name'] ?? ''));
        $tagline = trim((string)($body['tagline'] ?? ''));
        $nameLen = function_exists('mb_strlen') ? mb_strlen($name) : strlen($name);
        $tagLen = function_exists('mb_strlen') ? mb_strlen($tagline) : strlen($tagline);

        if ($nameLen < 2 || $nameLen > 60) {
            sendJson(['ok' => false, 'error' => 'Team name must be between 2 and 60 characters.'], 400);
        }
        if ($tagLen > 160) {
            sendJson(['ok' => false, 'error' => 'Tagline must be 160 characters or fewer.'], 400);
        }

        $friendIds = [];
        if (!empty($body['friendIds']) && is_array($body['friendIds'])) {
            foreach ($body['friendIds'] as $rawId) {
                $fid = (int)$rawId;
                if ($fid === $currentUserId || $fid <= 0) continue;
                if (!in_array($fid, $acceptedIds, true)) {
                    sendJson(['ok' => false, 'error' => 'Only accepted friends can be added to a team.'], 403);
                }
                if (!in_array($fid, $friendIds, true)) {
                    $friendIds[] = $fid;
                }
            }
        }

        $inviteCode = generateInviteCode($db);
        $db->beginTransaction();
        try {
            $stmt = $db->prepare(
                'INSERT INTO teams (name, tagline, invite_code, creator_id) VALUES (:name, :tagline, :code, :creator)'
            );
            $stmt->execute([
                ':name' => $name,
                ':tagline' => $tagline,
                ':code' => $inviteCode,
                ':creator' => $currentUserId
            ]);
            $teamId = (int)$db->lastInsertId();

            $stmtMember = $db->prepare(
                'INSERT INTO team_members (team_id, user_id, role, status) VALUES (:tid, :uid, :role, :status)'
            );
            $stmtMember->execute([
                ':tid' => $teamId,
                ':uid' => $currentUserId,
                ':role' => 'captain',
                ':status' => 'joined'
            ]);
            foreach ($friendIds as $fid) {
                $stmtMember->execute([
                    ':tid' => $teamId,
                    ':uid' => $fid,
                    ':role' => 'member',
                    ':status' => 'joined'
                ]);
            }
            $db->commit();
        } catch (\Throwable $e) {
            $db->rollBack();
            throw $e;
        }

        $team = buildTeamPayload($db, $teamId, $currentUserId, $acceptedIds, $acceptedMap);
        sendJson([
            'ok' => true,
            'team' => $team,
            'message' => 'Created team "' . $name . '".'
        ], 201);
    }

    if ($action === 'add_member') {
        $teamId = (int)($body['teamId'] ?? 0);
        $targetUserId = (int)($body['userId'] ?? 0);
        if ($teamId <= 0 || $targetUserId <= 0) {
            sendJson(['ok' => false, 'error' => 'teamId and userId are required.'], 400);
        }

        $stmtTeam = $db->prepare('SELECT * FROM teams WHERE id = :id LIMIT 1');
        $stmtTeam->execute([':id' => $teamId]);
        $teamRow = $stmtTeam->fetch();
        if (!$teamRow) {
            sendJson(['ok' => false, 'error' => 'Team not found.'], 404);
        }

        $stmtSelf = $db->prepare(
            "SELECT status FROM team_members WHERE team_id = :tid AND user_id = :uid AND status = 'joined'"
        );
        $stmtSelf->execute([':tid' => $teamId, ':uid' => $currentUserId]);
        if (!$stmtSelf->fetchColumn()) {
            sendJson(['ok' => false, 'error' => 'You must be on this team to add friends.'], 403);
        }

        if (!areAcceptedFriends($db, $currentUserId, $targetUserId)) {
            sendJson(['ok' => false, 'error' => 'Only accepted friends can be added to a team.'], 403);
        }

        $stmtCheck = $db->prepare('SELECT status FROM team_members WHERE team_id = :tid AND user_id = :uid');
        $stmtCheck->execute([':tid' => $teamId, ':uid' => $targetUserId]);
        $existingStatus = $stmtCheck->fetchColumn();
        if ($existingStatus === 'joined') {
            sendJson(['ok' => false, 'error' => 'That friend is already on the team.'], 409);
        }

        if ($existingStatus === 'invited') {
            $stmtUp = $db->prepare("UPDATE team_members SET status = 'joined' WHERE team_id = :tid AND user_id = :uid");
            $stmtUp->execute([':tid' => $teamId, ':uid' => $targetUserId]);
        } else {
            $stmtIns = $db->prepare(
                "INSERT INTO team_members (team_id, user_id, role, status) VALUES (:tid, :uid, 'member', 'joined')"
            );
            $stmtIns->execute([':tid' => $teamId, ':uid' => $targetUserId]);
        }

        $targetRow = fetchUserRowById($db, $targetUserId);
        $label = $targetRow ? '@' . $targetRow['username'] : 'Friend';
        $team = buildTeamPayload($db, $teamId, $currentUserId, $acceptedIds, $acceptedMap);
        sendJson([
            'ok' => true,
            'team' => $team,
            'message' => 'Added ' . $label . ' to ' . $teamRow['name'] . '.'
        ]);
    }

    if ($action === 'join') {
        $teamId = (int)($body['teamId'] ?? 0);
        $inviteCode = strtoupper(trim((string)($body['inviteCode'] ?? '')));

        $teamRow = null;
        $joinedByCode = false;

        if ($inviteCode !== '') {
            $stmt = $db->prepare('SELECT * FROM teams WHERE UPPER(invite_code) = :code LIMIT 1');
            $stmt->execute([':code' => $inviteCode]);
            $teamRow = $stmt->fetch() ?: null;
            if (!$teamRow) {
                sendJson(['ok' => false, 'error' => 'No team found with invite code ' . $inviteCode . '.'], 404);
            }
            $teamId = (int)$teamRow['id'];
            $joinedByCode = true;
        } elseif ($teamId > 0) {
            $stmt = $db->prepare('SELECT * FROM teams WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $teamId]);
            $teamRow = $stmt->fetch() ?: null;
        }

        if (!$teamRow) {
            sendJson(['ok' => false, 'error' => 'Team not found.'], 404);
        }

        $stmtCheck = $db->prepare('SELECT status FROM team_members WHERE team_id = :tid AND user_id = :uid');
        $stmtCheck->execute([':tid' => $teamId, ':uid' => $currentUserId]);
        $existingStatus = $stmtCheck->fetchColumn();
        if ($existingStatus === 'joined') {
            sendJson(['ok' => false, 'error' => 'You are already a member of ' . $teamRow['name'] . '.'], 409);
        }

        $authorized = $joinedByCode || ($existingStatus === 'invited');
        if (!$authorized) {
            if (in_array((int)$teamRow['creator_id'], $acceptedIds, true)) {
                $authorized = true;
            } else {
                $stmtMem = $db->prepare("SELECT user_id FROM team_members WHERE team_id = :tid AND status = 'joined'");
                $stmtMem->execute([':tid' => $teamId]);
                foreach ($stmtMem->fetchAll(PDO::FETCH_COLUMN) as $mid) {
                    if (in_array((int)$mid, $acceptedIds, true)) {
                        $authorized = true;
                        break;
                    }
                }
            }
        }

        if (!$authorized) {
            sendJson(['ok' => false, 'error' => 'You need an invite code or a friend on this team to join.'], 403);
        }

        if ($existingStatus === 'invited') {
            $stmtUp = $db->prepare("UPDATE team_members SET status = 'joined' WHERE team_id = :tid AND user_id = :uid");
            $stmtUp->execute([':tid' => $teamId, ':uid' => $currentUserId]);
        } else {
            $stmtIns = $db->prepare(
                "INSERT INTO team_members (team_id, user_id, role, status) VALUES (:tid, :uid, 'member', 'joined')"
            );
            $stmtIns->execute([':tid' => $teamId, ':uid' => $currentUserId]);
        }

        $team = buildTeamPayload($db, $teamId, $currentUserId, $acceptedIds, $acceptedMap);
        sendJson([
            'ok' => true,
            'team' => $team,
            'message' => 'Joined ' . $teamRow['name'] . '!'
        ]);
    }

    if ($action === 'remove_member' || $action === 'leave') {
        $teamId = (int)($body['teamId'] ?? 0);
        $targetUserId = $action === 'leave' ? $currentUserId : (int)($body['userId'] ?? $currentUserId);
        if ($teamId <= 0 || $targetUserId <= 0) {
            sendJson(['ok' => false, 'error' => 'teamId is required.'], 400);
        }

        $stmtTeam = $db->prepare('SELECT * FROM teams WHERE id = :id LIMIT 1');
        $stmtTeam->execute([':id' => $teamId]);
        $teamRow = $stmtTeam->fetch();
        if (!$teamRow) {
            sendJson(['ok' => false, 'error' => 'Team not found.'], 404);
        }

        $stmtSelfRole = $db->prepare("SELECT role FROM team_members WHERE team_id = :tid AND user_id = :uid AND status = 'joined'");
        $stmtSelfRole->execute([':tid' => $teamId, ':uid' => $currentUserId]);
        $selfRole = $stmtSelfRole->fetchColumn();
        if (!$selfRole) {
            sendJson(['ok' => false, 'error' => 'You are not a member of this team.'], 403);
        }

        if ($targetUserId !== $currentUserId && $selfRole !== 'captain') {
            sendJson(['ok' => false, 'error' => 'Only the team captain can remove other members.'], 403);
        }

        $stmtTargetRole = $db->prepare('SELECT role FROM team_members WHERE team_id = :tid AND user_id = :uid');
        $stmtTargetRole->execute([':tid' => $teamId, ':uid' => $targetUserId]);
        $targetRole = $stmtTargetRole->fetchColumn();
        if (!$targetRole) {
            sendJson(['ok' => false, 'error' => 'Member not found on this team.'], 404);
        }

        $stmtDel = $db->prepare('DELETE FROM team_members WHERE team_id = :tid AND user_id = :uid');
        $stmtDel->execute([':tid' => $teamId, ':uid' => $targetUserId]);

        $stmtRem = $db->prepare(
            "SELECT user_id FROM team_members WHERE team_id = :tid AND status = 'joined' ORDER BY joined_at ASC, user_id ASC"
        );
        $stmtRem->execute([':tid' => $teamId]);
        $remainingIds = array_map('intval', $stmtRem->fetchAll(PDO::FETCH_COLUMN));

        if (empty($remainingIds)) {
            $stmtDelTeam = $db->prepare('DELETE FROM teams WHERE id = :tid');
            $stmtDelTeam->execute([':tid' => $teamId]);
            sendJson([
                'ok' => true,
                'deletedTeam' => true,
                'message' => 'Left and disbanded "' . $teamRow['name'] . '".'
            ]);
        }

        if ($targetRole === 'captain') {
            $newCaptainId = $remainingIds[0];
            $stmtPromo = $db->prepare("UPDATE team_members SET role = 'captain' WHERE team_id = :tid AND user_id = :uid");
            $stmtPromo->execute([':tid' => $teamId, ':uid' => $newCaptainId]);
        }

        $team = buildTeamPayload($db, $teamId, $currentUserId, $acceptedIds, $acceptedMap);
        $targetRow = fetchUserRowById($db, $targetUserId);
        $label = $targetRow ? '@' . $targetRow['username'] : 'member';
        sendJson([
            'ok' => true,
            'team' => $team,
            'message' => $targetUserId === $currentUserId
                ? 'Left "' . $teamRow['name'] . '".'
                : 'Removed ' . $label . ' from "' . $teamRow['name'] . '".'
        ]);
    }

    if ($action === 'delete') {
        $teamId = (int)($body['teamId'] ?? 0);
        if ($teamId <= 0) {
            sendJson(['ok' => false, 'error' => 'teamId is required.'], 400);
        }
        $stmtTeam = $db->prepare('SELECT * FROM teams WHERE id = :id LIMIT 1');
        $stmtTeam->execute([':id' => $teamId]);
        $teamRow = $stmtTeam->fetch();
        if (!$teamRow) {
            sendJson(['ok' => false, 'error' => 'Team not found.'], 404);
        }
        $stmtRole = $db->prepare("SELECT role FROM team_members WHERE team_id = :tid AND user_id = :uid AND status = 'joined'");
        $stmtRole->execute([':tid' => $teamId, ':uid' => $currentUserId]);
        if ($stmtRole->fetchColumn() !== 'captain') {
            sendJson(['ok' => false, 'error' => 'Only the team captain can delete this team.'], 403);
        }
        $stmtDel = $db->prepare('DELETE FROM teams WHERE id = :tid');
        $stmtDel->execute([':tid' => $teamId]);
        sendJson([
            'ok' => true,
            'message' => 'Deleted team "' . $teamRow['name'] . '".'
        ]);
    }

    sendJson(['ok' => false, 'error' => 'Unsupported team action.'], 400);
} catch (\Throwable $e) {
    sendJson(['ok' => false, 'error' => 'Server error while handling team request.'], 500);
}
