// assets/js/home.js
import { fetchProfile } from './api.js';
import { AVATAR_PRESETS } from './profileStore.js';

function createStatItem(label, value, detail = '') {
    const group = document.createElement('div');
    group.className = 'home-stat-item';

    const dt = document.createElement('dt');
    dt.textContent = label;

    const dd = document.createElement('dd');
    dd.textContent = value;

    group.append(dt, dd);
    if (detail) {
        const sub = document.createElement('span');
        sub.className = 'home-stat-detail';
        sub.textContent = detail;
        group.appendChild(sub);
    }
    return group;
}

function createQuickActionCard({ href, title, description }) {
    const link = document.createElement('a');
    link.href = href;
    link.className = 'action-link-card';
    link.setAttribute('data-link', '');

    const article = document.createElement('article');
    article.className = 'card home-action-card';

    const heading = document.createElement('h3');
    heading.textContent = title;

    const desc = document.createElement('p');
    desc.textContent = description;

    article.append(heading, desc);
    link.appendChild(article);
    return link;
}

export function renderHome() {
    const page = document.createElement('div');
    page.className = 'home-page';

    // Hero
    const hero = document.createElement('header');
    hero.className = 'home-hero';

    const title = document.createElement('h1');
    title.className = 'page-title';
    title.textContent = 'Frame Friends';

    const subtitle = document.createElement('p');
    subtitle.className = 'home-subtitle';
    subtitle.textContent = 'Track pins, dial in your handicap, and bowl with friends.';

    hero.append(title, subtitle);
    page.appendChild(hero);

    // Single-destination Profile quick-link card (no nested interactive controls)
    const profileLink = document.createElement('a');
    profileLink.href = '/profile';
    profileLink.className = 'profile-link-card';
    profileLink.setAttribute('data-link', '');

    const profileCard = document.createElement('article');
    profileCard.className = 'card home-profile-card';

    const topRow = document.createElement('div');
    topRow.className = 'home-profile-top';

    const avatar = document.createElement('img');
    avatar.className = 'avatar avatar-lg';
    avatar.src = AVATAR_PRESETS[0].src;
    avatar.alt = '';
    avatar.width = 64;
    avatar.height = 64;

    const identity = document.createElement('div');
    identity.className = 'home-profile-identity';

    const nameHeading = document.createElement('h2');
    nameHeading.className = 'home-profile-name';
    nameHeading.textContent = 'Loading profile…';

    const handle = document.createElement('p');
    handle.className = 'screen-name';
    handle.textContent = ' ';

    const cta = document.createElement('span');
    cta.className = 'profile-cta';
    cta.innerHTML = 'View Profile <span aria-hidden="true">→</span>';

    identity.append(nameHeading, handle, cta);
    topRow.append(avatar, identity);

    const statStrip = document.createElement('dl');
    statStrip.className = 'home-stat-strip';
    statStrip.append(
        createStatItem('Avg', '—'),
        createStatItem('HDCP', '—'),
        createStatItem('High Game', '—'),
        createStatItem('Friends', '—')
    );

    profileCard.append(topRow, statStrip);
    profileLink.appendChild(profileCard);
    page.appendChild(profileLink);

    const statusLine = document.createElement('p');
    statusLine.className = 'form-feedback home-status-line';
    statusLine.setAttribute('role', 'status');
    statusLine.setAttribute('aria-live', 'polite');
    page.appendChild(statusLine);

    // Quick actions grid
    const actionsSection = document.createElement('section');
    actionsSection.className = 'home-actions';
    actionsSection.setAttribute('aria-labelledby', 'quick-actions-heading');

    const actionsHeading = document.createElement('h2');
    actionsHeading.id = 'quick-actions-heading';
    actionsHeading.className = 'section-heading';
    actionsHeading.textContent = 'Jump In';

    const actionsGrid = document.createElement('div');
    actionsGrid.className = 'home-actions-grid';
    actionsGrid.append(
        createQuickActionCard({
            href: '/scorekeeper',
            title: 'Scorekeeper',
            description: 'Tap, drag pins, or type frame scores'
        }),
        createQuickActionCard({
            href: '/teams',
            title: 'Teams',
            description: 'Build squads & join friends’ teams'
        }),
        createQuickActionCard({
            href: '/live-match',
            title: 'Live Match',
            description: 'Follow scores in real time'
        })
    );

    actionsSection.append(actionsHeading, actionsGrid);
    page.appendChild(actionsSection);

    let disposed = false;
    page._cleanup = () => {
        disposed = true;
    };

    (async () => {
        try {
            const payload = await fetchProfile();
            if (disposed) return;
            const { user, stats, friendsSummary } = payload;

            if (user.avatarUrl) {
                avatar.src = user.avatarUrl;
            }
            nameHeading.textContent = user.displayName;
            handle.textContent = user.screenName;

            const pendingNote = friendsSummary.pendingIncomingCount > 0
                ? `${friendsSummary.pendingIncomingCount} request${friendsSummary.pendingIncomingCount === 1 ? '' : 's'}`
                : friendsSummary.pendingOutgoingCount > 0
                    ? `+${friendsSummary.pendingOutgoingCount} pending`
                    : '';

            statStrip.replaceChildren(
                createStatItem('Avg', Number(stats.average).toFixed(1)),
                createStatItem('HDCP', String(stats.handicap)),
                createStatItem('High Game', String(stats.highGame)),
                createStatItem('Friends', String(friendsSummary.acceptedCount), pendingNote)
            );
            statusLine.textContent = '';
            statusLine.classList.remove('is-error');
        } catch (err) {
            if (disposed) return;
            nameHeading.textContent = 'Your Profile';
            handle.textContent = 'Open profile to retry';
            statusLine.textContent = `⚠ ${err.message || 'Unable to load profile stats.'}`;
            statusLine.classList.add('is-error');
        }
    })();

    return page;
}
