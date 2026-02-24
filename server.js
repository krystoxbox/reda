
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

app.use(express.static("public"));

const WORDS = require("./words.json");
const rooms = {};

function generateRoomCode() {
    return Math.random().toString(36).substring(2, 7).toUpperCase();
}

function getThreeRandomWords() {
    const shuffled = [...WORDS].sort(() => 0.5 - Math.random());
    return shuffled.slice(0,3);
}

function assignRandomRoles(room) {
    const indices = [...Array(room.players.length).keys()];
    const encoderIndex = indices[Math.floor(Math.random() * indices.length)];
    let decoderIndex;
    do {
        decoderIndex = indices[Math.floor(Math.random() * indices.length)];
    } while (decoderIndex === encoderIndex);

    room.encoderIndex = encoderIndex;
    room.decoderIndex = decoderIndex;
}

function startRound(code) {
    const room = rooms[code];
    if (!room || room.players.length < 3) return;

    assignRandomRoles(room);
    room.sabotages = [];
    room.description = "";
    room.secretWord = null;
    room.roundSaboteurPoints = {};

    const options = getThreeRandomWords();

    room.players.forEach((p, i) => {
        let role = "Saboteur";
        if (i === room.encoderIndex) role = "Encoder";
        if (i === room.decoderIndex) role = "Decoder";

        io.to(p.id).emit("roleAssigned", {
            role,
            encoder: room.players[room.encoderIndex].name,
            decoder: room.players[room.decoderIndex].name
        });
    });

    const encoder = room.players[room.encoderIndex];
    io.to(encoder.id).emit("wordOptions", options);
}

io.on("connection", socket => {

    socket.on("createRoom", (name, callback) => {
        const code = generateRoomCode();
        rooms[code] = { players: [], scores: {}, sabotages: [], creator: socket.id };
        rooms[code].players.push({ id: socket.id, name });
        rooms[code].scores[name] = 0;
        socket.join(code);
        callback({ code, isCreator: true });
        io.to(code).emit("updatePlayers", rooms[code].players);
    });

    socket.on("joinRoom", ({ code, name }, callback) => {
        const room = rooms[code];
        if (!room) return callback(false);
        room.players.push({ id: socket.id, name });
        room.scores[name] = 0;
        socket.join(code);
        io.to(code).emit("updatePlayers", room.players);
        callback(true);
    });

    socket.on("startRound", code => {
        const room = rooms[code];
        if (!room) return;
        if (room.players.length < 3) return;
        if (room.creator !== socket.id) return;
        startRound(code);
    });

    socket.on("selectWord", ({ code, word }) => {
        const room = rooms[code];
        room.secretWord = word;
        socket.emit("selectedWordConfirmed", word);
    });

    socket.on("submitDescription", ({ code, description }) => {
        const room = rooms[code];
        room.description = description;

        room.players.forEach((p, i) => {
            if (i !== room.encoderIndex && i !== room.decoderIndex) {
                io.to(p.id).emit("sabotagePhase", room.secretWord);
            }
        });

        io.to(room.players[room.decoderIndex].id)
            .emit("waitForSaboteurs");
    });

    socket.on("submitSabotage", ({ code, name, words }) => {
        const room = rooms[code];
        room.sabotages.push({ name, words });
        if (room.sabotages.length === room.players.length - 2) {
            processRedactions(code);
        }
    });

    socket.on("submitGuess", ({ code, guess }) => {
        const room = rooms[code];
        const correct = guess.toLowerCase() === room.secretWord;

        if (correct) {
            const encoder = room.players[room.encoderIndex].name;
            const decoder = room.players[room.decoderIndex].name;
            room.scores[encoder] += 4;
            room.scores[decoder] += 4;
        } else {
            for (let p in room.roundSaboteurPoints) {
                room.scores[p] += room.roundSaboteurPoints[p];
            }
        }

        io.to(code).emit("roundResult", {
            correct,
            secretWord: room.secretWord,
            scores: room.scores
        });

        const winner = Object.entries(room.scores)
            .find(([_, score]) => score >= 20);

        if (winner) {
            io.to(code).emit("gameOver", winner[0]);
            delete rooms[code];
            return;
        }

        setTimeout(() => startRound(code), 3000);
    });
});

function processRedactions(code) {
    const room = rooms[code];
    const wordMap = {};
    const sabCount = room.players.length - 2;
    room.roundSaboteurPoints = {};

    room.sabotages.forEach(entry => {
        const unique = [...new Set(entry.words)];
        unique.forEach(word => {
            if (!wordMap[word]) wordMap[word] = [];
            wordMap[word].push(entry.name);
        });
    });

    let result = room.description;

    for (let word in wordMap) {
        const players = wordMap[word];
        const regex = new RegExp("\\b" + word + "\\b", "gi");

        if (regex.test(result)) {
            if (sabCount === 1) {
                const p = players[0];
                room.roundSaboteurPoints[p] =
                    (room.roundSaboteurPoints[p] || 0) + 2;
            } else {
                players.forEach(p => {
                    const pts = players.length > 1 ? 1 : 2;
                    room.roundSaboteurPoints[p] =
                        (room.roundSaboteurPoints[p] || 0) + pts;
                });
            }
            result = result.replace(regex, "████");
        }
    }

    io.to(code).emit("decoderPhase", result);
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log("Running on " + PORT));
