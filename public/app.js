
const socket = io();
let roomCode, playerName, isCreator=false, role;

function toggleRules(){
const modal=document.getElementById("rulesModal");
modal.style.display = modal.style.display==="none" ? "block" : "none";
}

function create(){
playerName=nameInput.value.trim();
if(!playerName)return alert("Podaj nick");
socket.emit("createRoom",playerName,res=>{
roomCode=res.code;isCreator=res.isCreator;
init();
});
}

function join(){
playerName=nameInput.value.trim();
roomCode=codeInput.value.toUpperCase();
if(!playerName)return alert("Podaj nick");
socket.emit("joinRoom",{code:roomCode,name:playerName},s=>{
if(!s)return alert("Brak pokoju");
init();
});
}

function init(){
menu.style.display="none";
game.style.display="block";
roomCodeDisplay.innerHTML="Pokój: <b>"+roomCode+"</b>";
content.innerHTML=isCreator?
"<button onclick='startRound()'>Start gry</button>":
"<p>Czekaj na start...</p>";
}

function startRound(){
    content.innerHTML="<p>Gra startuje...</p>";
    socket.emit("startRound",roomCode);
}

socket.on("updatePlayers",list=>{
players.innerHTML="<b>Gracze:</b><br>"+list.map(p=>p.name).join("<br>");
});

socket.on("roleAssigned",data=>{
role=data.role;
info.innerHTML="Encoder: "+data.encoder+" | Decoder: "+data.decoder+"<br>Twoja rola: "+role;
});

socket.on("wordOptions",options=>{
if(role==="Encoder"){
content.innerHTML="<p>Wybierz hasło:</p>" +
options.map(w=>`<button onclick="selectWord('${w}')">${w}</button>`).join("");
}
});

function selectWord(word){
socket.emit("selectWord",{code:roomCode,word});
}

socket.on("selectedWordConfirmed",word=>{
content.innerHTML=`
<p><b>Wybrane hasło:</b> ${word}</p>
<textarea id="desc" placeholder="Opis"></textarea>
<button onclick="sendDesc()">Wyślij</button>`;
});

function sendDesc(){
socket.emit("submitDescription",{code:roomCode,description:desc.value});
content.innerHTML="<p>Wysłano ✔</p>";
}

socket.on("sabotagePhase",secret=>{
if(role==="Saboteur"){
content.innerHTML=`
<p>Hasło: <b>${secret}</b></p>
<textarea id="sabo" placeholder="Słowa oddziel spacją"></textarea>
<button onclick="sendSabo()">Wyślij</button>`;
}
});

function sendSabo(){
const words=sabo.value.toLowerCase().split(/\s+/);
socket.emit("submitSabotage",{code:roomCode,name:playerName,words});
content.innerHTML="<p>Wysłano ✔</p>";
}

socket.on("decoderPhase",descText=>{
if(role==="Decoder"){
content.innerHTML=`
<p>${descText}</p>
<input id="guess">
<button onclick="guessWord()">Zgadnij</button>`;
}
});

function guessWord(){ socket.emit("submitGuess",{code:roomCode,guess:guess.value}); }

socket.on("roundResult",data=>{
content.innerHTML=`
<h3>${data.correct?"✅ Zgadnięto!":"❌ Błędnie!"}</h3>
Hasło: ${data.secretWord}`;

scores.innerHTML="<br><b>Punkty:</b><br>"+Object.entries(data.scores)
.map(([n,s])=>n+": "+s).join("<br>");
});

socket.on("gameOver",winner=>{
alert("Wygrywa "+winner+"!");
location.reload();
});
