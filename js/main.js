// Точка входа: создаём игру и запускаем цикл.
import { Game } from './game/game.js';

const game = new Game(document.getElementById('scene'));
game.start();

// для отладки из консоли браузера
window.__game = game;
