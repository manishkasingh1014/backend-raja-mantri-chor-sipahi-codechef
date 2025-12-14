const express = require('express');
const { v4: uuidv4 } = require('uuid'); 
const bodyParser = require('body-parser');
const cors = require('cors');

const app = express();
app.use(bodyParser.json());
app.use(cors());

// --- IN-MEMORY DATABASE ---
const rooms = {};

// --- CONSTANTS ---
const ROLES = ['Raja', 'Mantri', 'Sipahi', 'Chor'];
const SCORES = {
    Raja: 1000,
    Mantri: 800,
    Sipahi: 500,
    Chor: 0
};

// --- HELPER FUNCTIONS ---
const shuffleArray = (array) => {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
};

// --- API ENDPOINTS ---

// 1. Create Room
app.post('/room/create', (req, res) => {
    const { playerName } = req.body;
    if (!playerName) return res.status(400).json({ error: 'Player name required' });

    const roomId = uuidv4().slice(0, 6); 
    const playerId = uuidv4();

    rooms[roomId] = {
        roomId,
        status: 'WAITING', 
        players: [{ id: playerId, name: playerName, role: null, score: 0 }],
        mantriId: null,
        chorId: null
    };

    res.json({ message: 'Room created', roomId, playerId });
});

// 2. Join Room
app.post('/room/join', (req, res) => {
    const { roomId, playerName } = req.body;
    const room = rooms[roomId];

    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (room.players.length >= 4) return res.status(400).json({ error: 'Room full' });
    if (room.status !== 'WAITING') return res.status(400).json({ error: 'Game already started' });

    const playerId = uuidv4();
    room.players.push({ id: playerId, name: playerName, role: null, score: 0 });

    res.json({ message: 'Joined room', roomId, playerId });
});

// 3. Get Players (Public info)
app.get('/room/players/:roomId', (req, res) => {
    const room = rooms[req.params.roomId];
    if (!room) return res.status(404).json({ error: 'Room not found' });

    const playerList = room.players.map(p => ({ name: p.name }));
    res.json({ players: playerList, count: room.players.length, status: room.status });
});

// 4. Assign Roles (System triggers this)
app.post('/room/assign/:roomId', (req, res) => {
    const room = rooms[req.params.roomId];
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (room.players.length !== 4) return res.status(400).json({ error: 'Need 4 players to start' });
    if (room.status !== 'WAITING') return res.status(400).json({ error: 'Roles already assigned' });

    const shuffledRoles = shuffleArray([...ROLES]);
    
    room.players.forEach((player, index) => {
        player.role = shuffledRoles[index];
        if (player.role === 'Mantri') room.mantriId = player.id;
        if (player.role === 'Chor') room.chorId = player.id;
    });

    room.status = 'GUESSING';
    res.json({ message: 'Roles assigned. Waiting for Mantri to guess.' });
});

// 5. Get My Role (Private View)
app.get('/role/me/:roomId/:playerId', (req, res) => {
    const { roomId, playerId } = req.params;
    const room = rooms[roomId];
    
    if (!room) return res.status(404).json({ error: 'Room not found' });
    
    const player = room.players.find(p => p.id === playerId);
    if (!player) return res.status(403).json({ error: 'Player not in room' });

    if (room.status === 'WAITING') return res.json({ role: 'WAITING_FOR_START' });

    res.json({ 
        role: player.role, 
        isMantri: player.role === 'Mantri' 
    });
});

// 6. Submit Guess (Mantri Only)
app.post('/guess/:roomId', (req, res) => {
    const { roomId } = req.params;
    const { playerId, suspectPlayerIndex } = req.body; 
    
    const room = rooms[roomId];
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (room.status !== 'GUESSING') return res.status(400).json({ error: 'Not in guessing phase' });
    if (playerId !== room.mantriId) return res.status(403).json({ error: 'Only Mantri can guess' });

    if (suspectPlayerIndex < 0 || suspectPlayerIndex > 3) return res.status(400).json({error: "Invalid suspect index"});
    
    const suspect = room.players[suspectPlayerIndex];
    if (suspect.id === playerId) return res.status(400).json({error: "Mantri cannot guess themselves"});

    const isCorrect = (suspect.role === 'Chor');

    room.players.forEach(p => {
        if (p.role === 'Raja') p.score = SCORES.Raja;
        if (p.role === 'Sipahi') p.score = SCORES.Sipahi;
        
        if (isCorrect) {
            if (p.role === 'Mantri') p.score = SCORES.Mantri;
            if (p.role === 'Chor') p.score = SCORES.Chor;
        } else {
            if (p.role === 'Mantri') p.score = 0;
            if (p.role === 'Chor') p.score = 800; 
        }
    });

    room.status = 'FINISHED';

    res.json({ 
        message: isCorrect ? 'Correct Guess!' : 'Wrong Guess!',
        chorWas: room.players.find(p => p.role === 'Chor').name,
        result: isCorrect
    });
});

// 7. Get Final Results & Leaderboard
app.get('/result/:roomId', (req, res) => {
    const room = rooms[req.params.roomId];
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (room.status !== 'FINISHED') return res.status(400).json({ error: 'Game not finished' });

    res.json({
        scoreboard: room.players.map(p => ({
            name: p.name,
            role: p.role,
            score: p.score
        })).sort((a,b) => b.score - a.score)
    });
});

// --- SERVER START ---
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Raja Mantri Backend running on http://localhost:${PORT}`);
});