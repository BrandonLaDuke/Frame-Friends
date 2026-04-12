// assets/js/scorekeeper.js

export function renderScorekeeper() {
    const container = document.createElement('div');
    container.classList.add('scorekeeper');
    
    // Header
    const h2 = document.createElement('h2');
    h2.className = 'page-title';
    h2.textContent = 'Scorekeeper';
    container.appendChild(h2);

    // Scoreboard (horizontal scrolling)
    const scoreboard = document.createElement('div');
    scoreboard.className = 'scoreboard-container';
    
    for (let i = 1; i <= 10; i++) {
        const frame = document.createElement('div');
        frame.className = `frame ${i === 1 ? 'active' : ''}`;
        frame.innerHTML = `
            <div class="frame-header">${i}</div>
            <div class="rolls">
                <div class="roll" id="f${i}-r1"></div>
                <div class="roll" id="f${i}-r2"></div>
                ${i === 10 ? `<div class="roll" id="f${i}-r3"></div>` : ''}
            </div>
            <div class="frame-score" id="f${i}-score"></div>
        `;
        scoreboard.appendChild(frame);
    }
    container.appendChild(scoreboard);

    // 10-Pin Deck String
    container.innerHTML += `
        <div class="pin-deck">
            <div class="pin pin-7" data-pin="7">7</div>
            <div class="pin pin-8" data-pin="8">8</div>
            <div class="pin pin-9" data-pin="9">9</div>
            <div class="pin pin-10" data-pin="10">10</div>
            
            <div class="pin pin-4" data-pin="4">4</div>
            <div class="pin pin-5" data-pin="5">5</div>
            <div class="pin pin-6" data-pin="6">6</div>
            
            <div class="pin pin-2" data-pin="2">2</div>
            <div class="pin pin-3" data-pin="3">3</div>
            
            <div class="pin pin-1" data-pin="1">1</div>
        </div>
        <div class="action-buttons">
            <button class="btn" id="btn-gutter">Gutter (-)</button>
            <button class="btn primary-action" id="btn-next">Next Roll</button>
        </div>
    `;

    // Add interactivity to the newly created elements once returned
    setTimeout(() => setupScorekeeperInteractivity(container), 0);
    
    return container;
}

function setupScorekeeperInteractivity(container) {
    const pins = container.querySelectorAll('.pin');
    pins.forEach(pin => {
        pin.addEventListener('click', () => {
            pin.classList.toggle('down');
        });
    });

    const btnNext = container.querySelector('#btn-next');
    if (btnNext) {
        btnNext.addEventListener('click', () => {
            const downPins = container.querySelectorAll('.pin.down').length;
            console.log("Pins down: ", downPins);
            // Here you'd update state array, recalculate score, and reset pins if needed
            // For example:
            // updateGameState(downPins);
            // renderStateToUI();
            
            // To animate a reset:
            pins.forEach(p => p.classList.remove('down'));
        });
    }
}
