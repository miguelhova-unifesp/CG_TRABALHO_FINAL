// Ponto de entrada: carrega o CSS da interface e cria o jogo (ver game.js).
import './ui/ui.css';
import { createGame } from './game.js';

createGame({ canvas: document.getElementById('game') });
