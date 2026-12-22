// assets/js/profile.js
import { AVATAR_PRESETS } from './profileStore.js';
import {
    fetchProfile,
    saveProfile,
    searchUsers,
    lookupUserByToken,
    fetchFriends,
    sendFriendRequest,
    acceptFriend,
    declineFriend,
    removeFriendApi,
    enableDialogLightDismissFallback
} from './api.js';
import { createMyQrDialog, createQrScannerDialog } from './qrFriend.js';

function cropImageToDataUrl(file, size = 160) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read the selected image.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('Please choose a valid image file.'));
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = size;
                canvas.height = size;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    reject(new Error('Canvas is unavailable in this browser.'));
                    return;
                }
                const side = Math.min(img.width, img.height);
                const sx = (img.width - side) / 2;
                const sy = (img.height - side) / 2;
                ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
                resolve(canvas.toDataURL('image/jpeg', 0.82));
            };
            img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
    });
}

function formatPersonStats(person) {
    return `Avg ${Number(person.average ?? 0).toFixed(1)} · HDCP ${person.handicap ?? 0}`;
}

export function renderProfile() {
    let profileData = null;
    let friendsData = { accepted: [], incoming: [], outgoing: [] };
    let draftAvatarId = AVATAR_PRESETS[0].id;
    let draftAvatarUrl = AVATAR_PRESETS[0].src;
    let disposed = false;
    let searchTimer = null;
    let searchAbort = null;
    let lastSearchQuery = '';

    const page = document.createElement('div');
    page.className = 'profile-page';

    // Deep-link QR invite banner (shown when arriving via ?addFriend=<token>)
    const qrBanner = document.createElement('article');
    qrBanner.className = 'card qr-invite-banner';
    qrBanner.hidden = true;
    page.appendChild(qrBanner);

    // 1. Profile hero card
    const heroCard = document.createElement('section');
    heroCard.className = 'card profile-hero-card';

    const backLink = document.createElement('a');
    backLink.href = '/';
    backLink.className = 'back-link';
    backLink.setAttribute('data-link', '');
    backLink.innerHTML = '<span aria-hidden="true">←</span> Back to Home';
    heroCard.appendChild(backLink);

    const heroRow = document.createElement('div');
    heroRow.className = 'profile-hero-row';

    const heroAvatar = document.createElement('img');
    heroAvatar.className = 'avatar avatar-xl';
    heroAvatar.src = AVATAR_PRESETS[0].src;
    heroAvatar.alt = '';
    heroAvatar.width = 84;
    heroAvatar.height = 84;

    const identity = document.createElement('div');
    identity.className = 'profile-identity';

    const heroName = document.createElement('h1');
    heroName.className = 'profile-name';
    heroName.textContent = 'Loading…';

    const heroScreenName = document.createElement('p');
    heroScreenName.className = 'screen-name';
    heroScreenName.textContent = '';

    const heroMeta = document.createElement('p');
    heroMeta.className = 'profile-meta';
    heroMeta.textContent = '';

    identity.append(heroName, heroScreenName, heroMeta);

    const btnEditProfile = document.createElement('button');
    btnEditProfile.type = 'button';
    btnEditProfile.className = 'btn-subtle';
    btnEditProfile.id = 'btn-edit-profile';
    btnEditProfile.textContent = 'Edit Profile';
    btnEditProfile.disabled = true;

    heroRow.append(heroAvatar, identity, btnEditProfile);
    heroCard.appendChild(heroRow);

    const profileNotice = document.createElement('p');
    profileNotice.id = 'profile-notice';
    profileNotice.className = 'form-feedback profile-notice';
    profileNotice.setAttribute('role', 'status');
    profileNotice.setAttribute('aria-live', 'polite');
    heroCard.appendChild(profileNotice);

    page.appendChild(heroCard);

    // 2. Bowling stats section
    const statsSection = document.createElement('section');
    statsSection.className = 'profile-section';
    statsSection.setAttribute('aria-labelledby', 'stats-heading');

    const statsHeading = document.createElement('h2');
    statsHeading.id = 'stats-heading';
    statsHeading.className = 'section-heading';
    statsHeading.textContent = 'Bowling Stats';
    statsSection.appendChild(statsHeading);

    const primaryStatsRow = document.createElement('div');
    primaryStatsRow.className = 'stats-highlight-grid';

    const avgCard = document.createElement('article');
    avgCard.className = 'card stat-highlight-card';
    const avgLabel = document.createElement('h3');
    avgLabel.textContent = 'Average';
    const avgValue = document.createElement('p');
    avgValue.className = 'stat-highlight-value';
    avgValue.id = 'stat-average';
    avgValue.textContent = '—';
    const avgSub = document.createElement('p');
    avgSub.className = 'stat-sub';
    avgSub.textContent = 'Season average';
    avgCard.append(avgLabel, avgValue, avgSub);

    const hdcpCard = document.createElement('article');
    hdcpCard.className = 'card stat-highlight-card stat-highlight-teal';
    const hdcpLabel = document.createElement('h3');
    hdcpLabel.textContent = 'Handicap';
    const hdcpValue = document.createElement('p');
    hdcpValue.className = 'stat-highlight-value';
    hdcpValue.id = 'stat-handicap';
    hdcpValue.textContent = '—';
    const hdcpSub = document.createElement('p');
    hdcpSub.className = 'stat-sub';
    hdcpSub.id = 'stat-handicap-rule';
    hdcpSub.textContent = '90% of 220';
    hdcpCard.append(hdcpLabel, hdcpValue, hdcpSub);

    primaryStatsRow.append(avgCard, hdcpCard);
    statsSection.appendChild(primaryStatsRow);

    const secondaryGrid = document.createElement('dl');
    secondaryGrid.className = 'stats-secondary-grid';
    statsSection.appendChild(secondaryGrid);

    const recentCard = document.createElement('article');
    recentCard.className = 'card recent-games-card';
    const recentHeading = document.createElement('h3');
    recentHeading.className = 'recent-games-heading';
    recentHeading.textContent = 'Recent Games';
    const recentList = document.createElement('ul');
    recentList.className = 'recent-games-list';
    recentList.setAttribute('role', 'list');
    recentCard.append(recentHeading, recentList);
    statsSection.appendChild(recentCard);

    page.appendChild(statsSection);

    // 3. Friends section (with Search + My QR Code + Scan QR)
    const friendsSection = document.createElement('section');
    friendsSection.className = 'profile-section';
    friendsSection.setAttribute('aria-labelledby', 'friends-heading');

    const friendsHeader = document.createElement('div');
    friendsHeader.className = 'section-header-row friends-header-row';
    const friendsTitleGroup = document.createElement('div');
    friendsTitleGroup.className = 'friends-title-group';
    const friendsHeading = document.createElement('h2');
    friendsHeading.id = 'friends-heading';
    friendsHeading.className = 'section-heading';
    friendsHeading.textContent = 'Friends';
    const friendsCountPill = document.createElement('span');
    friendsCountPill.className = 'count-pill';
    friendsCountPill.id = 'friends-count-pill';
    friendsCountPill.textContent = '—';
    friendsTitleGroup.append(friendsHeading, friendsCountPill);

    const qrToolbar = document.createElement('div');
    qrToolbar.className = 'friends-toolbar';
    const btnShowQr = document.createElement('button');
    btnShowQr.type = 'button';
    btnShowQr.className = 'btn-subtle';
    btnShowQr.id = 'btn-show-qr';
    btnShowQr.textContent = 'My QR Code';
    btnShowQr.disabled = true;

    const btnOpenScanner = document.createElement('button');
    btnOpenScanner.type = 'button';
    btnOpenScanner.className = 'btn btn-compact';
    btnOpenScanner.id = 'btn-open-scanner';
    btnOpenScanner.textContent = 'Scan QR';

    qrToolbar.append(btnShowQr, btnOpenScanner);
    friendsHeader.append(friendsTitleGroup, qrToolbar);
    friendsSection.appendChild(friendsHeader);

    // Feedback region shared for friend actions
    const friendFeedback = document.createElement('p');
    friendFeedback.id = 'add-friend-feedback';
    friendFeedback.className = 'form-feedback friends-feedback';
    friendFeedback.setAttribute('role', 'status');
    friendFeedback.setAttribute('aria-live', 'polite');

    // Find New Friends <search> card
    const searchLandmark = document.createElement('search');
    searchLandmark.className = 'card friend-search-card';

    const searchForm = document.createElement('form');
    searchForm.id = 'friend-search-form';
    searchForm.noValidate = true;

    const searchLabel = document.createElement('label');
    searchLabel.className = 'field-label';
    searchLabel.setAttribute('for', 'friend-search-input');
    searchLabel.textContent = 'Find new friends by name or @screenName';

    const searchRow = document.createElement('div');
    searchRow.className = 'add-friend-row';

    const searchInput = document.createElement('input');
    searchInput.id = 'friend-search-input';
    searchInput.name = 'q';
    searchInput.type = 'search';
    searchInput.placeholder = 'Search bowlers (e.g. cosmic, @Pin)';
    searchInput.setAttribute('autocomplete', 'off');
    searchInput.setAttribute('autocorrect', 'off');
    searchInput.setAttribute('autocapitalize', 'none');
    searchInput.setAttribute('spellcheck', 'false');
    searchInput.setAttribute('enterkeyhint', 'search');
    searchInput.setAttribute('aria-describedby', 'search-status');

    const searchSubmitBtn = document.createElement('button');
    searchSubmitBtn.type = 'submit';
    searchSubmitBtn.className = 'btn';
    searchSubmitBtn.textContent = 'Search';

    searchRow.append(searchInput, searchSubmitBtn);

    const searchStatus = document.createElement('p');
    searchStatus.id = 'search-status';
    searchStatus.className = 'search-status';
    searchStatus.setAttribute('role', 'status');
    searchStatus.setAttribute('aria-live', 'polite');
    searchStatus.textContent = 'Discover bowlers on Frame Friends';

    const searchResultsList = document.createElement('ul');
    searchResultsList.id = 'search-results-list';
    searchResultsList.className = 'friends-list search-results-list';
    searchResultsList.setAttribute('role', 'list');

    searchForm.append(searchLabel, searchRow, searchStatus);
    searchLandmark.append(searchForm, searchResultsList);
    friendsSection.append(searchLandmark, friendFeedback);

    // Incoming Requests
    const requestsWrap = document.createElement('div');
    requestsWrap.className = 'friends-group';
    requestsWrap.hidden = true;
    const requestsHeading = document.createElement('h3');
    requestsHeading.className = 'subsection-heading';
    requestsHeading.textContent = 'Friend Requests';
    const requestsList = document.createElement('ul');
    requestsList.className = 'friends-list';
    requestsList.setAttribute('role', 'list');
    requestsWrap.append(requestsHeading, requestsList);
    friendsSection.appendChild(requestsWrap);

    // Accepted + Pending Outgoing Friends
    const friendsListWrap = document.createElement('div');
    friendsListWrap.className = 'friends-group';
    const friendsListHeading = document.createElement('h3');
    friendsListHeading.className = 'subsection-heading';
    friendsListHeading.textContent = 'Your Friends';
    const friendsList = document.createElement('ul');
    friendsList.className = 'friends-list';
    friendsList.setAttribute('role', 'list');
    const friendsEmpty = document.createElement('p');
    friendsEmpty.className = 'card empty-state';
    friendsEmpty.textContent = 'No friends yet. Search above or scan a bowler’s QR code to connect.';
    friendsListWrap.append(friendsListHeading, friendsList, friendsEmpty);
    friendsSection.appendChild(friendsListWrap);

    page.appendChild(friendsSection);

    // 4. Edit Profile native <dialog>
    const editDialog = document.createElement('dialog');
    editDialog.className = 'profile-dialog';
    editDialog.id = 'edit-profile-dialog';
    editDialog.setAttribute('closedby', 'any');
    editDialog.setAttribute('aria-labelledby', 'edit-profile-title');
    enableDialogLightDismissFallback(editDialog);

    const editForm = document.createElement('form');
    editForm.className = 'edit-profile-form';
    editForm.id = 'edit-profile-form';
    editForm.noValidate = true;

    const dialogTitle = document.createElement('h1');
    dialogTitle.id = 'edit-profile-title';
    dialogTitle.textContent = 'Edit Profile';

    const previewWrap = document.createElement('div');
    previewWrap.className = 'avatar-preview-wrap';
    const previewImg = document.createElement('img');
    previewImg.className = 'avatar avatar-lg';
    previewImg.src = draftAvatarUrl;
    previewImg.alt = 'Selected profile picture preview';
    previewImg.width = 64;
    previewImg.height = 64;
    previewWrap.appendChild(previewImg);

    const nameField = document.createElement('div');
    nameField.className = 'field';
    const nameLabel = document.createElement('label');
    nameLabel.setAttribute('for', 'edit-display-name');
    nameLabel.textContent = 'Display Name';
    const nameInput = document.createElement('input');
    nameInput.id = 'edit-display-name';
    nameInput.name = 'displayName';
    nameInput.type = 'text';
    nameInput.maxLength = 50;
    nameInput.required = true;
    nameField.append(nameLabel, nameInput);

    const screenField = document.createElement('div');
    screenField.className = 'field';
    const screenLabel = document.createElement('label');
    screenLabel.setAttribute('for', 'edit-screen-name');
    screenLabel.textContent = 'Screen Name';
    const screenInput = document.createElement('input');
    screenInput.id = 'edit-screen-name';
    screenInput.name = 'screenName';
    screenInput.type = 'text';
    screenInput.maxLength = 25;
    screenInput.required = true;
    screenInput.setAttribute('autocomplete', 'off');
    screenInput.setAttribute('autocorrect', 'off');
    screenInput.setAttribute('autocapitalize', 'none');
    screenInput.setAttribute('spellcheck', 'false');
    screenField.append(screenLabel, screenInput);

    const avatarFieldset = document.createElement('fieldset');
    avatarFieldset.className = 'avatar-picker-fieldset';
    const avatarLegend = document.createElement('legend');
    avatarLegend.textContent = 'Profile Picture';
    avatarFieldset.appendChild(avatarLegend);

    const presetGrid = document.createElement('div');
    presetGrid.className = 'avatar-preset-grid';
    const presetRadios = [];

    for (const preset of AVATAR_PRESETS) {
        const label = document.createElement('label');
        label.className = 'avatar-choice';

        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'avatarPreset';
        radio.value = preset.id;
        radio.className = 'visually-hidden';

        const img = document.createElement('img');
        img.className = 'avatar avatar-md';
        img.src = preset.src;
        img.alt = preset.label;
        img.width = 48;
        img.height = 48;

        const check = document.createElement('span');
        check.className = 'avatar-choice-check';
        check.setAttribute('aria-hidden', 'true');
        check.textContent = '✓';

        radio.addEventListener('change', () => {
            if (radio.checked) {
                draftAvatarId = preset.id;
                draftAvatarUrl = preset.src;
                previewImg.src = draftAvatarUrl;
            }
        });

        label.append(radio, img, check);
        presetGrid.appendChild(label);
        presetRadios.push(radio);
    }
    avatarFieldset.appendChild(presetGrid);

    const uploadRow = document.createElement('div');
    uploadRow.className = 'avatar-upload-row';
    const uploadLabel = document.createElement('label');
    uploadLabel.className = 'btn-subtle upload-avatar-label';
    uploadLabel.setAttribute('for', 'avatar-file-input');
    uploadLabel.textContent = 'Upload Photo';
    const uploadInput = document.createElement('input');
    uploadInput.id = 'avatar-file-input';
    uploadInput.className = 'visually-hidden';
    uploadInput.type = 'file';
    uploadInput.accept = 'image/*';
    uploadRow.append(uploadLabel, uploadInput);
    avatarFieldset.appendChild(uploadRow);

    const editFeedback = document.createElement('p');
    editFeedback.id = 'edit-profile-feedback';
    editFeedback.className = 'form-feedback';
    editFeedback.setAttribute('role', 'status');
    editFeedback.setAttribute('aria-live', 'polite');

    const dialogFooter = document.createElement('footer');
    dialogFooter.className = 'dialog-footer';
    const btnCancelEdit = document.createElement('button');
    btnCancelEdit.type = 'button';
    btnCancelEdit.className = 'btn-subtle';
    btnCancelEdit.id = 'btn-cancel-edit';
    btnCancelEdit.textContent = 'Cancel';
    const btnSaveEdit = document.createElement('button');
    btnSaveEdit.type = 'submit';
    btnSaveEdit.className = 'btn';
    btnSaveEdit.textContent = 'Save Profile';
    dialogFooter.append(btnCancelEdit, btnSaveEdit);

    editForm.append(
        dialogTitle,
        previewWrap,
        nameField,
        screenField,
        avatarFieldset,
        editFeedback,
        dialogFooter
    );
    editDialog.appendChild(editForm);
    page.appendChild(editDialog);

    // 5. My QR Code & Mobile Scanner dialogs
    let myQrDialog;
    let scannerDialog;

    myQrDialog = createMyQrDialog({
        onOpenScanner: () => scannerDialog.open()
    });
    scannerDialog = createQrScannerDialog({
        onOpenMyQr: () => {
            if (profileData) {
                myQrDialog.open({
                    url: profileData.qr.url,
                    screenName: profileData.user.screenName
                });
            }
        },
        onFriendAdded: async (res) => {
            setFeedback(friendFeedback, res.message, false);
            await Promise.all([refreshProfile(), refreshFriends(), runSearch(lastSearchQuery)]);
        }
    });

    page.append(myQrDialog.dialog, scannerDialog.dialog);

    // --- UI helpers ---

    function setFeedback(el, message, isError = false) {
        el.textContent = isError && message ? `⚠ ${message}` : message;
        el.classList.toggle('is-error', isError);
    }

    function renderProfileSection() {
        if (!profileData) return;
        const { user, stats, friendsSummary } = profileData;

        heroAvatar.src = user.avatarUrl || AVATAR_PRESETS[0].src;
        heroName.textContent = user.displayName;
        heroScreenName.textContent = user.screenName;
        heroMeta.textContent =
            `${stats.totalGames} ${stats.totalGames === 1 ? 'Game' : 'Games'} · ` +
            `${friendsSummary.acceptedCount} ${friendsSummary.acceptedCount === 1 ? 'Friend' : 'Friends'}`;

        avgValue.textContent = Number(stats.average).toFixed(1);
        hdcpValue.textContent = String(stats.handicap);
        hdcpSub.textContent = stats.handicapRuleLabel;

        const secondaryStats = [
            ['Games Played', String(stats.totalGames)],
            ['High Game', String(stats.highGame)],
            ['High Series', String(stats.highSeries)],
            ['Strike %', `${stats.strikePct}%`],
            ['Spare %', `${stats.sparePct}%`],
            ['Clean Frames', `${stats.cleanFramePct}%`]
        ];
        secondaryGrid.replaceChildren(
            ...secondaryStats.map(([label, val]) => {
                const cell = document.createElement('div');
                cell.className = 'card stat-mini-card';
                const dt = document.createElement('dt');
                dt.textContent = label;
                const dd = document.createElement('dd');
                dd.textContent = val;
                cell.append(dt, dd);
                return cell;
            })
        );

        recentList.replaceChildren(
            ...(stats.recentGames || []).map(game => {
                const li = document.createElement('li');
                li.className = 'recent-game-chip';
                const numSpan = document.createElement('span');
                numSpan.className = 'recent-game-num';
                numSpan.textContent = `G${game.gameNumber}`;
                const scoreSpan = document.createElement('strong');
                scoreSpan.textContent = String(game.score);
                li.append(numSpan, scoreSpan);
                return li;
            })
        );

        btnEditProfile.disabled = false;
        btnShowQr.disabled = false;
    }

    function buildPersonRow({ person, avatarSizeClass, badgeText, badgeClass, actions }) {
        const li = document.createElement('li');
        li.className = 'card friend-item';

        const img = document.createElement('img');
        img.className = `avatar ${avatarSizeClass}`;
        img.src = person.avatarUrl || AVATAR_PRESETS[0].src;
        img.alt = '';
        img.width = avatarSizeClass === 'avatar-sm' ? 40 : 48;
        img.height = img.width;

        const info = document.createElement('div');
        info.className = 'friend-info';

        const nameRow = document.createElement('div');
        nameRow.className = 'friend-name-row';

        const nameEl = document.createElement('strong');
        nameEl.className = 'friend-display-name';
        nameEl.textContent = person.displayName;
        nameRow.appendChild(nameEl);

        if (badgeText) {
            const badge = document.createElement('span');
            badge.className = `status-badge ${badgeClass}`;
            badge.textContent = badgeText;
            nameRow.appendChild(badge);
        }

        const handleEl = document.createElement('p');
        handleEl.className = 'screen-name friend-handle';
        handleEl.textContent = person.screenName;

        const statsEl = document.createElement('p');
        statsEl.className = 'friend-stats';
        statsEl.textContent = formatPersonStats(person);

        info.append(nameRow, handleEl, statsEl);

        const actionsWrap = document.createElement('div');
        actionsWrap.className = 'friend-actions';
        actionsWrap.append(...actions);

        li.append(img, info, actionsWrap);
        return li;
    }

    function renderFriendsSection() {
        const acceptedCount = friendsData.accepted.length;
        const outgoingCount = friendsData.outgoing.length;
        friendsCountPill.textContent = outgoingCount > 0
            ? `${acceptedCount} · ${outgoingCount} pending`
            : `${acceptedCount}`;

        if (profileData) {
            profileData.friendsSummary = {
                acceptedCount,
                pendingOutgoingCount: outgoingCount,
                pendingIncomingCount: friendsData.incoming.length
            };
            heroMeta.textContent =
                `${profileData.stats.totalGames} ${profileData.stats.totalGames === 1 ? 'Game' : 'Games'} · ` +
                `${acceptedCount} ${acceptedCount === 1 ? 'Friend' : 'Friends'}`;
        }

        // Incoming requests
        requestsWrap.hidden = friendsData.incoming.length === 0;
        requestsList.replaceChildren(
            ...friendsData.incoming.map(req => {
                const acceptBtn = document.createElement('button');
                acceptBtn.type = 'button';
                acceptBtn.className = 'btn btn-compact';
                acceptBtn.textContent = 'Accept';
                acceptBtn.setAttribute('aria-label', `Accept friend request from ${req.screenName}`);
                acceptBtn.addEventListener('click', async () => {
                    acceptBtn.disabled = true;
                    try {
                        const res = await acceptFriend(req.id);
                        setFeedback(friendFeedback, res.message, false);
                        await Promise.all([refreshFriends(), runSearch(lastSearchQuery)]);
                    } catch (err) {
                        acceptBtn.disabled = false;
                        setFeedback(friendFeedback, err.message, true);
                    }
                });

                const declineBtn = document.createElement('button');
                declineBtn.type = 'button';
                declineBtn.className = 'btn-subtle';
                declineBtn.textContent = 'Decline';
                declineBtn.setAttribute('aria-label', `Decline friend request from ${req.screenName}`);
                declineBtn.addEventListener('click', async () => {
                    declineBtn.disabled = true;
                    try {
                        const res = await declineFriend(req.id);
                        setFeedback(friendFeedback, res.message, false);
                        await Promise.all([refreshFriends(), runSearch(lastSearchQuery)]);
                    } catch (err) {
                        declineBtn.disabled = false;
                        setFeedback(friendFeedback, err.message, true);
                    }
                });

                return buildPersonRow({
                    person: req,
                    avatarSizeClass: 'avatar-sm',
                    badgeText: 'Request',
                    badgeClass: 'status-request',
                    actions: [acceptBtn, declineBtn]
                });
            })
        );

        // Combined accepted + outgoing pending
        const combined = [
            ...friendsData.accepted,
            ...friendsData.outgoing
        ];
        friendsEmpty.hidden = combined.length > 0;
        friendsList.hidden = combined.length === 0;

        friendsList.replaceChildren(
            ...combined.map(friend => {
                const isPending = friend.status === 'pending';
                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'btn-subtle btn-danger-subtle';
                removeBtn.textContent = isPending ? 'Cancel' : 'Remove';
                removeBtn.setAttribute(
                    'aria-label',
                    isPending
                        ? `Cancel friend request to ${friend.screenName}`
                        : `Remove ${friend.screenName} from friends`
                );
                removeBtn.addEventListener('click', async () => {
                    removeBtn.disabled = true;
                    try {
                        const res = await removeFriendApi(friend.id, isPending ? 'cancel' : 'remove');
                        setFeedback(friendFeedback, res.message, false);
                        await Promise.all([refreshFriends(), runSearch(lastSearchQuery)]);
                    } catch (err) {
                        removeBtn.disabled = false;
                        setFeedback(friendFeedback, err.message, true);
                    }
                });

                return buildPersonRow({
                    person: friend,
                    avatarSizeClass: 'avatar-md',
                    badgeText: isPending ? 'Pending' : 'Friends',
                    badgeClass: isPending ? 'status-pending' : 'status-accepted',
                    actions: [removeBtn]
                });
            })
        );
    }

    function renderSearchResults(users, query) {
        if (!users.length) {
            searchStatus.textContent = query
                ? `No bowlers matched "${query}".`
                : 'No new bowlers left to discover right now.';
            searchResultsList.replaceChildren();
            return;
        }

        searchStatus.textContent = query
            ? `Found ${users.length} bowler${users.length === 1 ? '' : 's'} for "${query}".`
            : `Showing ${users.length} discoverable bowler${users.length === 1 ? '' : 's'}.`;

        searchResultsList.replaceChildren(
            ...users.map(user => {
                const actions = [];
                let badgeText = '';
                let badgeClass = '';

                if (user.relationship === 'accepted') {
                    badgeText = 'Friends';
                    badgeClass = 'status-accepted';
                    const doneBtn = document.createElement('button');
                    doneBtn.type = 'button';
                    doneBtn.className = 'btn-subtle';
                    doneBtn.textContent = 'Added';
                    doneBtn.disabled = true;
                    actions.push(doneBtn);
                } else if (user.relationship === 'pending_outgoing') {
                    badgeText = 'Pending';
                    badgeClass = 'status-pending';
                    const cancelBtn = document.createElement('button');
                    cancelBtn.type = 'button';
                    cancelBtn.className = 'btn-subtle btn-danger-subtle';
                    cancelBtn.textContent = 'Cancel';
                    cancelBtn.setAttribute('aria-label', `Cancel request to ${user.screenName}`);
                    cancelBtn.addEventListener('click', async () => {
                        cancelBtn.disabled = true;
                        try {
                            const res = await removeFriendApi(user.id, 'cancel');
                            setFeedback(friendFeedback, res.message, false);
                            await Promise.all([refreshFriends(), runSearch(lastSearchQuery)]);
                        } catch (err) {
                            cancelBtn.disabled = false;
                            setFeedback(friendFeedback, err.message, true);
                        }
                    });
                    actions.push(cancelBtn);
                } else if (user.relationship === 'pending_incoming') {
                    badgeText = 'Request';
                    badgeClass = 'status-request';
                    const accBtn = document.createElement('button');
                    accBtn.type = 'button';
                    accBtn.className = 'btn btn-compact';
                    accBtn.textContent = 'Accept';
                    accBtn.setAttribute('aria-label', `Accept request from ${user.screenName}`);
                    accBtn.addEventListener('click', async () => {
                        accBtn.disabled = true;
                        try {
                            const res = await acceptFriend(user.id);
                            setFeedback(friendFeedback, res.message, false);
                            await Promise.all([refreshFriends(), runSearch(lastSearchQuery)]);
                        } catch (err) {
                            accBtn.disabled = false;
                            setFeedback(friendFeedback, err.message, true);
                        }
                    });
                    actions.push(accBtn);
                } else {
                    const addBtn = document.createElement('button');
                    addBtn.type = 'button';
                    addBtn.className = 'btn-subtle btn-add-suggested';
                    addBtn.textContent = '+ Add Friend';
                    addBtn.setAttribute('aria-label', `Add ${user.screenName} as friend`);
                    addBtn.addEventListener('click', async () => {
                        addBtn.disabled = true;
                        try {
                            const res = await sendFriendRequest({ userId: user.id });
                            setFeedback(friendFeedback, res.message, false);
                            await Promise.all([refreshFriends(), runSearch(lastSearchQuery)]);
                        } catch (err) {
                            addBtn.disabled = false;
                            setFeedback(friendFeedback, err.message, true);
                        }
                    });
                    actions.push(addBtn);
                }

                return buildPersonRow({
                    person: user,
                    avatarSizeClass: 'avatar-sm',
                    badgeText,
                    badgeClass,
                    actions
                });
            })
        );
    }

    function renderQrInviteBanner(user) {
        qrBanner.hidden = false;
        const header = document.createElement('div');
        header.className = 'qr-banner-header';
        const kicker = document.createElement('span');
        kicker.className = 'status-badge status-request';
        kicker.textContent = 'QR Invite';
        const dismissBtn = document.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.className = 'btn-subtle';
        dismissBtn.textContent = 'Dismiss';
        dismissBtn.addEventListener('click', () => {
            qrBanner.hidden = true;
        });
        header.append(kicker, dismissBtn);

        const row = document.createElement('div');
        row.className = 'scanner-preview-top';
        const img = document.createElement('img');
        img.className = 'avatar avatar-md';
        img.src = user.avatarUrl || AVATAR_PRESETS[0].src;
        img.alt = '';
        img.width = 48;
        img.height = 48;
        const info = document.createElement('div');
        info.className = 'friend-info';
        const name = document.createElement('strong');
        name.className = 'friend-display-name';
        name.textContent = user.displayName;
        const handle = document.createElement('p');
        handle.className = 'screen-name friend-handle';
        handle.textContent = user.screenName;
        const stats = document.createElement('p');
        stats.className = 'friend-stats';
        stats.textContent = formatPersonStats(user);
        info.append(name, handle, stats);
        row.append(img, info);

        const actionBtn = document.createElement('button');
        actionBtn.type = 'button';
        actionBtn.className = 'btn';
        if (user.relationship === 'self') {
            actionBtn.textContent = "That's You";
            actionBtn.disabled = true;
        } else if (user.relationship === 'accepted') {
            actionBtn.textContent = 'Already Friends';
            actionBtn.disabled = true;
        } else if (user.relationship === 'pending_outgoing') {
            actionBtn.textContent = 'Request Pending';
            actionBtn.disabled = true;
        } else if (user.relationship === 'pending_incoming') {
            actionBtn.textContent = 'Accept Friend Request';
            actionBtn.addEventListener('click', async () => {
                actionBtn.disabled = true;
                try {
                    const res = await acceptFriend(user.id);
                    actionBtn.textContent = 'Already Friends';
                    setFeedback(friendFeedback, res.message, false);
                    await Promise.all([refreshFriends(), runSearch(lastSearchQuery)]);
                } catch (err) {
                    actionBtn.disabled = false;
                    setFeedback(friendFeedback, err.message, true);
                }
            });
        } else {
            actionBtn.textContent = 'Send Friend Request';
            actionBtn.addEventListener('click', async () => {
                actionBtn.disabled = true;
                try {
                    const res = await sendFriendRequest({ qrToken: user.qrToken });
                    actionBtn.textContent = res.status === 'accepted' ? 'Already Friends' : 'Request Pending';
                    setFeedback(friendFeedback, res.message, false);
                    await Promise.all([refreshFriends(), runSearch(lastSearchQuery)]);
                } catch (err) {
                    actionBtn.disabled = false;
                    setFeedback(friendFeedback, err.message, true);
                }
            });
        }

        const actions = document.createElement('div');
        actions.className = 'scanner-preview-actions';
        actions.appendChild(actionBtn);

        qrBanner.replaceChildren(header, row, actions);
    }

    // --- Data loading ---

    async function refreshProfile() {
        try {
            const payload = await fetchProfile();
            if (disposed) return;
            profileData = payload;
            draftAvatarUrl = payload.user.avatarUrl || AVATAR_PRESETS[0].src;
            renderProfileSection();
        } catch (err) {
            if (disposed) return;
            setFeedback(profileNotice, err.message || 'Could not load profile.', true);
        }
    }

    async function refreshFriends() {
        try {
            const payload = await fetchFriends();
            if (disposed) return;
            friendsData = payload;
            renderFriendsSection();
        } catch (err) {
            if (disposed) return;
            setFeedback(friendFeedback, err.message || 'Could not load friends.', true);
        }
    }

    async function runSearch(query) {
        lastSearchQuery = query;
        if (searchAbort) {
            searchAbort.abort();
        }
        searchAbort = new AbortController();
        try {
            const payload = await searchUsers(query, searchAbort.signal, 12);
            if (disposed) return;
            renderSearchResults(payload.users || [], query);
        } catch (err) {
            if (disposed || err.name === 'AbortError') return;
            searchStatus.textContent = err.message || 'Unable to search bowlers.';
        }
    }

    async function checkQrDeepLink() {
        const params = new URLSearchParams(window.location.search);
        const token = params.get('addFriend');
        if (!token) return;

        // Clear query string cleanly so reloads don't repeat the invite banner
        window.history.replaceState(null, '', window.location.pathname);

        try {
            const res = await lookupUserByToken(token);
            if (disposed) return;
            renderQrInviteBanner(res.user);
        } catch (err) {
            if (disposed) return;
            setFeedback(friendFeedback, err.message || 'That QR invite link is invalid.', true);
        }
    }

    // --- Event listeners ---

    btnShowQr.addEventListener('click', () => {
        if (!profileData) return;
        myQrDialog.open({
            url: profileData.qr.url,
            screenName: profileData.user.screenName
        });
    });

    btnOpenScanner.addEventListener('click', () => {
        scannerDialog.open();
    });

    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        const q = searchInput.value.trim();
        searchTimer = setTimeout(() => {
            runSearch(q);
        }, 220);
    });

    searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        clearTimeout(searchTimer);
        runSearch(searchInput.value.trim());
    });

    btnEditProfile.addEventListener('click', () => {
        if (!profileData) return;
        draftAvatarUrl = profileData.user.avatarUrl || AVATAR_PRESETS[0].src;
        const matchedPreset = AVATAR_PRESETS.find(p => p.src === draftAvatarUrl);
        draftAvatarId = matchedPreset ? matchedPreset.id : 'custom';
        previewImg.src = draftAvatarUrl;
        nameInput.value = profileData.user.displayName;
        screenInput.value = profileData.user.screenName;
        nameInput.removeAttribute('aria-invalid');
        screenInput.removeAttribute('aria-invalid');
        setFeedback(editFeedback, '', false);
        uploadInput.value = '';
        for (const radio of presetRadios) {
            radio.checked = radio.value === draftAvatarId;
        }
        if (typeof editDialog.showModal === 'function') {
            editDialog.showModal();
        } else {
            editDialog.setAttribute('open', '');
        }
    });

    btnCancelEdit.addEventListener('click', () => editDialog.close());

    nameInput.addEventListener('input', () => {
        nameInput.removeAttribute('aria-invalid');
        if (editFeedback.classList.contains('is-error')) setFeedback(editFeedback, '', false);
    });

    screenInput.addEventListener('input', () => {
        screenInput.removeAttribute('aria-invalid');
        if (editFeedback.classList.contains('is-error')) setFeedback(editFeedback, '', false);
    });

    uploadInput.addEventListener('change', async () => {
        const file = uploadInput.files?.[0];
        if (!file) return;
        try {
            const dataUrl = await cropImageToDataUrl(file, 160);
            draftAvatarId = 'custom';
            draftAvatarUrl = dataUrl;
            previewImg.src = draftAvatarUrl;
            for (const radio of presetRadios) {
                radio.checked = false;
            }
            setFeedback(editFeedback, 'Photo ready. Click Save Profile to apply.', false);
        } catch (err) {
            setFeedback(editFeedback, err.message || 'Unable to load image.', true);
        }
    });

    editForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        btnSaveEdit.disabled = true;
        try {
            const payload = await saveProfile({
                displayName: nameInput.value,
                screenName: screenInput.value,
                avatarUrl: draftAvatarUrl
            });
            profileData = payload;
            editDialog.close();
            renderProfileSection();
            setFeedback(profileNotice, payload.message || 'Profile updated.', false);
        } catch (err) {
            const msg = err.message || 'Unable to save profile.';
            const targetInput = msg.toLowerCase().includes('display name') ? nameInput : screenInput;
            targetInput.setAttribute('aria-invalid', 'true');
            setFeedback(editFeedback, msg, true);
            targetInput.focus();
        } finally {
            btnSaveEdit.disabled = false;
        }
    });

    page._cleanup = () => {
        disposed = true;
        clearTimeout(searchTimer);
        if (searchAbort) searchAbort.abort();
        scannerDialog.cleanup();
        if (myQrDialog.dialog.open) myQrDialog.dialog.close();
        if (editDialog.open) editDialog.close();
    };

    // Initial load
    Promise.all([refreshProfile(), refreshFriends(), runSearch(''), checkQrDeepLink()]);

    return page;
}
