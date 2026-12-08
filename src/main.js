// entrada do jogo: so carrega o css e chama o createGame
import './ui/ui.css';
import { createGame } from './game.js';

createGame({ canvas: document.getElementById('game') });
