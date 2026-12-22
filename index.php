<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Frame Friends | Bowling Social</title>
    <meta name="description" content="A mobile-first bowling social SPA. Track your scores, calculate handicaps, and follow live matches.">
    <!-- Fonts -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;800&family=Inter:wght@400;500;700&display=swap" rel="stylesheet">
    
    <!-- CSS -->
    <link rel="stylesheet" href="/assets/css/style.css">
    <link rel="stylesheet" href="/assets/css/scorekeeper.css">
    <link rel="stylesheet" href="/assets/css/profile.css">
</head>
<body>
    <nav class="bottom-nav" aria-label="Primary">
        <a href="/" class="nav-link" data-link>Home</a>
        <a href="/scorekeeper" class="nav-link" data-link>Scorekeeper</a>
        <a href="/live-match" class="nav-link" data-link>Live Match</a>
        <a href="/teams" class="nav-link" data-link>Teams</a>
        <a href="/profile" class="nav-link" data-link>Profile</a>
    </nav>

    <main id="app-root">
        <!-- Content will be injected here by router.js -->
    </main>

    <!-- JS -->
    <script type="module" src="/assets/js/app.js"></script>
</body>
</html>
