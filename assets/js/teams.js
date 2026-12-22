// assets/js/teams.js
import {
    fetchTeams,
    createTeam,
    addFriendToTeam,
    joinTeam,
    removeTeamMember,
    leaveTeam,
    deleteTeam,
    enableDialogLightDismissFallback
} from './api.js';
import { AVATAR_PRESETS } from './profileStore.js';

export function renderTeams() {
    let teamsData = { myTeams: [], friendTeams: [], acceptedFriends: [] };
    let disposed = false;

    const page = document.createElement('div');
    page.className = 'teams-page';

    // Header
    const header = document.createElement('div');
    header.className = 'scorekeeper-header';

    const title = document.createElement('h1');
    title.className = 'page-title';
    title.textContent = 'Teams';

    const btnCreateTeam = document.createElement('button');
    btnCreateTeam.type = 'button';
    btnCreateTeam.className = 'btn btn-compact';
    btnCreateTeam.id = 'btn-create-team';
    btnCreateTeam.textContent = '+ Create Team';

    header.append(title, btnCreateTeam);
    page.appendChild(header);

    const feedback = document.createElement('p');
    feedback.id = 'teams-feedback';
    feedback.className = 'form-feedback';
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');
    page.appendChild(feedback);

    // My Teams section
    const myTeamsSection = document.createElement('section');
    myTeamsSection.className = 'profile-section';
    myTeamsSection.setAttribute('aria-labelledby', 'my-teams-heading');
    const myTeamsHeading = document.createElement('h2');
    myTeamsHeading.id = 'my-teams-heading';
    myTeamsHeading.className = 'section-heading';
    myTeamsHeading.textContent = 'My Teams';
    const myTeamsList = document.createElement('div');
    myTeamsList.className = 'teams-list';
    const myTeamsEmpty = document.createElement('p');
    myTeamsEmpty.className = 'card empty-state';
    myTeamsEmpty.textContent = 'You are not on a team yet. Create one or join a friend’s squad below.';
    myTeamsEmpty.hidden = true;
    myTeamsSection.append(myTeamsHeading, myTeamsList, myTeamsEmpty);
    page.appendChild(myTeamsSection);

    // Friends' Teams section
    const friendTeamsSection = document.createElement('section');
    friendTeamsSection.className = 'profile-section';
    friendTeamsSection.setAttribute('aria-labelledby', 'friend-teams-heading');
    const friendTeamsHeading = document.createElement('h2');
    friendTeamsHeading.id = 'friend-teams-heading';
    friendTeamsHeading.className = 'section-heading';
    friendTeamsHeading.textContent = 'Friends’ Teams You Can Join';
    const friendTeamsList = document.createElement('div');
    friendTeamsList.className = 'teams-list';
    const friendTeamsEmpty = document.createElement('p');
    friendTeamsEmpty.className = 'card empty-state';
    friendTeamsEmpty.textContent = 'No open teams from friends right now. Add friends on your Profile page or join with an invite code.';
    friendTeamsEmpty.hidden = true;
    friendTeamsSection.append(friendTeamsHeading, friendTeamsList, friendTeamsEmpty);
    page.appendChild(friendTeamsSection);

    // Join by Invite Code card
    const joinForm = document.createElement('form');
    joinForm.className = 'card join-code-form';
    joinForm.id = 'join-code-form';
    joinForm.noValidate = true;

    const joinLabel = document.createElement('label');
    joinLabel.className = 'field-label';
    joinLabel.setAttribute('for', 'team-invite-code-input');
    joinLabel.textContent = 'Join a team by invite code';

    const joinRow = document.createElement('div');
    joinRow.className = 'add-friend-row';
    const joinInput = document.createElement('input');
    joinInput.id = 'team-invite-code-input';
    joinInput.name = 'inviteCode';
    joinInput.type = 'text';
    joinInput.placeholder = 'e.g. AC-7740';
    joinInput.setAttribute('autocomplete', 'off');
    joinInput.setAttribute('autocorrect', 'off');
    joinInput.setAttribute('autocapitalize', 'characters');
    joinInput.setAttribute('spellcheck', 'false');
    const joinBtn = document.createElement('button');
    joinBtn.type = 'submit';
    joinBtn.className = 'btn';
    joinBtn.textContent = 'Join Team';
    joinRow.append(joinInput, joinBtn);
    joinForm.append(joinLabel, joinRow);
    page.appendChild(joinForm);

    // Create Team native <dialog>
    const createDialog = document.createElement('dialog');
    createDialog.className = 'profile-dialog';
    createDialog.id = 'create-team-dialog';
    createDialog.setAttribute('closedby', 'any');
    createDialog.setAttribute('aria-labelledby', 'create-team-title');
    enableDialogLightDismissFallback(createDialog);

    const createForm = document.createElement('form');
    createForm.className = 'edit-profile-form';
    createForm.id = 'create-team-form';
    createForm.noValidate = true;

    const dialogTitle = document.createElement('h1');
    dialogTitle.id = 'create-team-title';
    dialogTitle.textContent = 'Create Team';

    const nameField = document.createElement('div');
    nameField.className = 'field';
    const nameLabel = document.createElement('label');
    nameLabel.setAttribute('for', 'new-team-name');
    nameLabel.textContent = 'Team Name';
    const nameInput = document.createElement('input');
    nameInput.id = 'new-team-name';
    nameInput.name = 'name';
    nameInput.type = 'text';
    nameInput.maxLength = 60;
    nameInput.required = true;
    nameInput.placeholder = 'e.g. Strike Force';
    nameField.append(nameLabel, nameInput);

    const tagField = document.createElement('div');
    tagField.className = 'field';
    const tagLabel = document.createElement('label');
    tagLabel.setAttribute('for', 'new-team-tagline');
    tagLabel.textContent = 'League / Night (optional)';
    const tagInput = document.createElement('input');
    tagInput.id = 'new-team-tagline';
    tagInput.name = 'tagline';
    tagInput.type = 'text';
    tagInput.maxLength = 160;
    tagInput.placeholder = 'e.g. Friday Night Trio';
    tagField.append(tagLabel, tagInput);

    const friendsFieldset = document.createElement('fieldset');
    friendsFieldset.className = 'avatar-picker-fieldset';
    const friendsLegend = document.createElement('legend');
    friendsLegend.textContent = 'Add Accepted Friends (optional)';
    friendsFieldset.appendChild(friendsLegend);

    const checkboxList = document.createElement('div');
    checkboxList.className = 'friend-checkbox-list';
    friendsFieldset.appendChild(checkboxList);

    const createFeedback = document.createElement('p');
    createFeedback.className = 'form-feedback';
    createFeedback.setAttribute('role', 'status');
    createFeedback.setAttribute('aria-live', 'polite');

    const dialogFooter = document.createElement('footer');
    dialogFooter.className = 'dialog-footer';
    const cancelCreateBtn = document.createElement('button');
    cancelCreateBtn.type = 'button';
    cancelCreateBtn.className = 'btn-subtle';
    cancelCreateBtn.textContent = 'Cancel';
    const submitCreateBtn = document.createElement('button');
    submitCreateBtn.type = 'submit';
    submitCreateBtn.className = 'btn';
    submitCreateBtn.textContent = 'Create Team';
    dialogFooter.append(cancelCreateBtn, submitCreateBtn);

    createForm.append(dialogTitle, nameField, tagField, friendsFieldset, createFeedback, dialogFooter);
    createDialog.appendChild(createForm);
    page.appendChild(createDialog);

    // --- Render helpers ---

    function setFeedback(el, message, isError = false) {
        el.textContent = isError && message ? `⚠ ${message}` : message;
        el.classList.toggle('is-error', isError);
    }

    function createTeamStatsStrip(team) {
        const dl = document.createElement('dl');
        dl.className = 'team-stats-strip';
        const items = [
            ['Team Avg', Number(team.teamAverage).toFixed(1)],
            ['Team HDCP', String(team.teamHandicap)],
            ['Combined', String(team.teamCombined)]
        ];
        for (const [label, val] of items) {
            const g = document.createElement('div');
            g.className = 'home-stat-item';
            const dt = document.createElement('dt');
            dt.textContent = label;
            const dd = document.createElement('dd');
            dd.textContent = val;
            g.append(dt, dd);
            dl.appendChild(g);
        }
        return dl;
    }

    function buildMyTeamCard(team) {
        const card = document.createElement('article');
        card.className = 'card team-card';
        card.dataset.teamId = String(team.id);

        const top = document.createElement('div');
        top.className = 'team-card-top';

        const titleWrap = document.createElement('div');
        titleWrap.className = 'team-title-wrap';
        const h3 = document.createElement('h3');
        h3.className = 'team-name';
        h3.textContent = team.name;
        titleWrap.appendChild(h3);
        if (team.tagline) {
            const sub = document.createElement('p');
            sub.className = 'team-tagline';
            sub.textContent = team.tagline;
            titleWrap.appendChild(sub);
        }

        const metaRight = document.createElement('div');
        metaRight.className = 'team-meta-right';
        const codeBtn = document.createElement('button');
        codeBtn.type = 'button';
        codeBtn.className = 'invite-code-pill';
        codeBtn.textContent = `Code: ${team.inviteCode}`;
        codeBtn.setAttribute('aria-label', `Copy invite code ${team.inviteCode} for ${team.name}`);
        codeBtn.addEventListener('click', async () => {
            try {
                if (navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(team.inviteCode);
                    setFeedback(feedback, `Copied invite code ${team.inviteCode}.`, false);
                    return;
                }
            } catch {
                // Fall through
            }
            setFeedback(feedback, `Share invite code ${team.inviteCode} with friends.`, false);
        });
        metaRight.appendChild(codeBtn);

        top.append(titleWrap, metaRight);
        card.appendChild(top);
        card.appendChild(createTeamStatsStrip(team));

        // Roster
        const rosterHeading = document.createElement('h4');
        rosterHeading.className = 'team-subheading';
        rosterHeading.textContent = `Roster (${team.memberCount})`;
        card.appendChild(rosterHeading);

        const rosterList = document.createElement('ul');
        rosterList.className = 'team-roster-list';
        rosterList.setAttribute('role', 'list');

        for (const member of team.members) {
            const li = document.createElement('li');
            li.className = 'team-roster-row';

            const img = document.createElement('img');
            img.className = 'avatar avatar-sm';
            img.src = member.avatarUrl || AVATAR_PRESETS[0].src;
            img.alt = '';
            img.width = 40;
            img.height = 40;

            const info = document.createElement('div');
            info.className = 'friend-info';
            const nameRow = document.createElement('div');
            nameRow.className = 'friend-name-row';
            const nameEl = document.createElement('strong');
            nameEl.className = 'friend-display-name';
            nameEl.textContent = member.displayName;
            nameRow.appendChild(nameEl);

            const roleBadge = document.createElement('span');
            roleBadge.className = member.role === 'captain'
                ? 'status-badge status-request'
                : 'status-badge status-accepted';
            roleBadge.textContent = member.role === 'captain' ? 'Captain' : 'Member';
            nameRow.appendChild(roleBadge);

            const handleEl = document.createElement('p');
            handleEl.className = 'screen-name friend-handle';
            handleEl.textContent = member.screenName;

            const statsEl = document.createElement('p');
            statsEl.className = 'friend-stats';
            statsEl.textContent = `Avg ${Number(member.average).toFixed(1)} · HDCP ${member.handicap}`;

            info.append(nameRow, handleEl, statsEl);
            li.append(img, info);

            if (team.isCaptain && member.role !== 'captain') {
                const remBtn = document.createElement('button');
                remBtn.type = 'button';
                remBtn.className = 'btn-subtle btn-danger-subtle';
                remBtn.textContent = 'Remove';
                remBtn.setAttribute('aria-label', `Remove ${member.screenName} from ${team.name}`);
                remBtn.addEventListener('click', async () => {
                    remBtn.disabled = true;
                    try {
                        const res = await removeTeamMember(team.id, member.id);
                        setFeedback(feedback, res.message, false);
                        await refreshTeams();
                    } catch (err) {
                        remBtn.disabled = false;
                        setFeedback(feedback, err.message, true);
                    }
                });
                li.appendChild(remBtn);
            }

            rosterList.appendChild(li);
        }
        card.appendChild(rosterList);

        // Eligible accepted friends to add inline
        const eligiblePanel = document.createElement('div');
        eligiblePanel.className = 'eligible-friends-panel';
        const eligHeading = document.createElement('h4');
        eligHeading.className = 'team-subheading';
        eligHeading.textContent = 'Add Friend to Team';
        eligiblePanel.appendChild(eligHeading);

        if (team.eligibleFriends.length > 0) {
            const eligList = document.createElement('ul');
            eligList.className = 'team-roster-list';
            eligList.setAttribute('role', 'list');

            for (const friend of team.eligibleFriends) {
                const li = document.createElement('li');
                li.className = 'team-roster-row eligible-friend-row';

                const img = document.createElement('img');
                img.className = 'avatar avatar-sm';
                img.src = friend.avatarUrl || AVATAR_PRESETS[0].src;
                img.alt = '';
                img.width = 40;
                img.height = 40;

                const info = document.createElement('div');
                info.className = 'friend-info';
                const nameEl = document.createElement('strong');
                nameEl.className = 'friend-display-name';
                nameEl.textContent = friend.displayName;
                const metaEl = document.createElement('p');
                metaEl.className = 'friend-stats';
                metaEl.textContent = `${friend.screenName} · Avg ${Number(friend.average).toFixed(1)}`;
                info.append(nameEl, metaEl);

                const addBtn = document.createElement('button');
                addBtn.type = 'button';
                addBtn.className = 'btn-subtle btn-add-suggested';
                addBtn.textContent = '+ Add to Team';
                addBtn.setAttribute('aria-label', `Add ${friend.screenName} to ${team.name}`);
                addBtn.addEventListener('click', async () => {
                    addBtn.disabled = true;
                    try {
                        const res = await addFriendToTeam(team.id, friend.id);
                        setFeedback(feedback, res.message, false);
                        await refreshTeams();
                    } catch (err) {
                        addBtn.disabled = false;
                        setFeedback(feedback, err.message, true);
                    }
                });

                li.append(img, info, addBtn);
                eligList.appendChild(li);
            }
            eligiblePanel.appendChild(eligList);
        } else {
            const note = document.createElement('p');
            note.className = 'team-empty-note';
            note.innerHTML = 'All of your accepted friends are on this squad. ';
            const link = document.createElement('a');
            link.href = '/profile';
            link.setAttribute('data-link', '');
            link.textContent = 'Add more friends →';
            note.appendChild(link);
            eligiblePanel.appendChild(note);
        }
        card.appendChild(eligiblePanel);

        // Team footer actions
        const footer = document.createElement('footer');
        footer.className = 'team-card-footer';
        const leaveBtn = document.createElement('button');
        leaveBtn.type = 'button';
        leaveBtn.className = 'btn-subtle btn-danger-subtle';
        leaveBtn.textContent = 'Leave Team';
        leaveBtn.setAttribute('aria-label', `Leave ${team.name}`);
        leaveBtn.addEventListener('click', async () => {
            leaveBtn.disabled = true;
            try {
                const res = await leaveTeam(team.id);
                setFeedback(feedback, res.message, false);
                await refreshTeams();
            } catch (err) {
                leaveBtn.disabled = false;
                setFeedback(feedback, err.message, true);
            }
        });
        footer.appendChild(leaveBtn);

        if (team.isCaptain) {
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn-subtle btn-danger-subtle';
            delBtn.textContent = 'Delete Team';
            delBtn.setAttribute('aria-label', `Delete ${team.name}`);
            delBtn.addEventListener('click', async () => {
                delBtn.disabled = true;
                try {
                    const res = await deleteTeam(team.id);
                    setFeedback(feedback, res.message, false);
                    await refreshTeams();
                } catch (err) {
                    delBtn.disabled = false;
                    setFeedback(feedback, err.message, true);
                }
            });
            footer.appendChild(delBtn);
        }
        card.appendChild(footer);
        return card;
    }

    function buildFriendTeamCard(team) {
        const card = document.createElement('article');
        card.className = 'card team-card friend-team-card';
        card.dataset.teamId = String(team.id);

        const top = document.createElement('div');
        top.className = 'team-card-top';

        const titleWrap = document.createElement('div');
        titleWrap.className = 'team-title-wrap';
        const h3 = document.createElement('h3');
        h3.className = 'team-name';
        h3.textContent = team.name;
        titleWrap.appendChild(h3);
        const capText = team.captain
            ? `${team.tagline ? `${team.tagline} · ` : ''}Captain ${team.captain.screenName}`
            : team.tagline || '';
        if (capText) {
            const sub = document.createElement('p');
            sub.className = 'team-tagline';
            sub.textContent = capText;
            titleWrap.appendChild(sub);
        }

        const joinBtn = document.createElement('button');
        joinBtn.type = 'button';
        joinBtn.className = 'btn btn-compact';
        joinBtn.textContent = 'Join Team';
        joinBtn.setAttribute('aria-label', `Join ${team.name}`);
        joinBtn.addEventListener('click', async () => {
            joinBtn.disabled = true;
            try {
                const res = await joinTeam({ teamId: team.id });
                setFeedback(feedback, res.message, false);
                await refreshTeams();
            } catch (err) {
                joinBtn.disabled = false;
                setFeedback(feedback, err.message, true);
            }
        });

        top.append(titleWrap, joinBtn);
        card.appendChild(top);
        card.appendChild(createTeamStatsStrip(team));

        const avatarStack = document.createElement('div');
        avatarStack.className = 'roster-avatar-stack';
        for (const m of team.members) {
            const img = document.createElement('img');
            img.className = 'avatar avatar-sm';
            img.src = m.avatarUrl || AVATAR_PRESETS[0].src;
            img.alt = m.screenName;
            img.width = 36;
            img.height = 36;
            avatarStack.appendChild(img);
        }
        const namesSummary = document.createElement('span');
        namesSummary.className = 'friend-stats';
        namesSummary.textContent = team.members.map(m => m.screenName).join(', ');
        avatarStack.appendChild(namesSummary);
        card.appendChild(avatarStack);

        return card;
    }

    function renderAll() {
        myTeamsEmpty.hidden = teamsData.myTeams.length > 0;
        myTeamsList.replaceChildren(...teamsData.myTeams.map(buildMyTeamCard));

        friendTeamsEmpty.hidden = teamsData.friendTeams.length > 0;
        friendTeamsList.replaceChildren(...teamsData.friendTeams.map(buildFriendTeamCard));
    }

    function populateCreateFriendCheckboxes() {
        const friends = teamsData.acceptedFriends || [];
        if (friends.length === 0) {
            const p = document.createElement('p');
            p.className = 'team-empty-note';
            p.textContent = 'No accepted friends yet. You can add them after creating the team.';
            checkboxList.replaceChildren(p);
            return;
        }
        checkboxList.replaceChildren(
            ...friends.map(friend => {
                const label = document.createElement('label');
                label.className = 'friend-checkbox-row';
                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.name = 'friendIds';
                cb.value = String(friend.id);
                const img = document.createElement('img');
                img.className = 'avatar avatar-sm';
                img.src = friend.avatarUrl || AVATAR_PRESETS[0].src;
                img.alt = '';
                img.width = 32;
                img.height = 32;
                const txt = document.createElement('span');
                txt.textContent = `${friend.displayName} (${friend.screenName})`;
                label.append(cb, img, txt);
                return label;
            })
        );
    }

    async function refreshTeams() {
        try {
            const payload = await fetchTeams();
            if (disposed) return;
            teamsData = payload;
            renderAll();
        } catch (err) {
            if (disposed) return;
            setFeedback(feedback, err.message || 'Could not load teams.', true);
        }
    }

    // Event listeners
    btnCreateTeam.addEventListener('click', () => {
        nameInput.value = '';
        tagInput.value = '';
        nameInput.removeAttribute('aria-invalid');
        setFeedback(createFeedback, '', false);
        populateCreateFriendCheckboxes();
        if (typeof createDialog.showModal === 'function') {
            createDialog.showModal();
        } else {
            createDialog.setAttribute('open', '');
        }
    });

    cancelCreateBtn.addEventListener('click', () => createDialog.close());

    createForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const checkedIds = [...createForm.querySelectorAll('input[name="friendIds"]:checked')]
            .map(el => Number.parseInt(el.value, 10));
        submitCreateBtn.disabled = true;
        try {
            const res = await createTeam({
                name: nameInput.value,
                tagline: tagInput.value,
                friendIds: checkedIds
            });
            createDialog.close();
            setFeedback(feedback, res.message, false);
            await refreshTeams();
        } catch (err) {
            nameInput.setAttribute('aria-invalid', 'true');
            setFeedback(createFeedback, err.message || 'Could not create team.', true);
            nameInput.focus();
        } finally {
            submitCreateBtn.disabled = false;
        }
    });

    joinForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = joinInput.value.trim();
        if (!code) {
            setFeedback(feedback, 'Enter a team invite code.', true);
            joinInput.focus();
            return;
        }
        joinBtn.disabled = true;
        try {
            const res = await joinTeam({ inviteCode: code });
            joinInput.value = '';
            setFeedback(feedback, res.message, false);
            await refreshTeams();
        } catch (err) {
            setFeedback(feedback, err.message || 'Could not join team.', true);
        } finally {
            joinBtn.disabled = false;
        }
    });

    page._cleanup = () => {
        disposed = true;
        if (createDialog.open) createDialog.close();
    };

    refreshTeams();

    return page;
}
