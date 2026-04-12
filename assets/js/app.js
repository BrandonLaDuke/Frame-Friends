// assets/js/app.js
import { Router } from './router.js';
import { sseClient } from './sse.js';

document.addEventListener('DOMContentLoaded', () => {
    // Initialize standard SPA logic
    const appRouter = new Router('app-root');
    appRouter.handleRoute(window.location.pathname);

    // Initialize SSE Client for live updates
    sseClient.connect();

    // Listen locally for updates injected by SSE
    document.addEventListener('liveMatchUpdate', (e) => {
        const liveMatchContainer = document.getElementById('sse-content');
        if (liveMatchContainer) {
            const data = e.detail;
            let list = data.payload.map(match => `<li>Game ID: ${match.id} | Score: ${match.total_score}</li>`).join('');
            liveMatchContainer.innerHTML = `<ul>${list}</ul>`;
        }
    });
});
