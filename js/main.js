// Точка входа: загружаем модели машин, затем создаём игру и запускаем цикл.
import { Game } from './game/game.js';
import { loadCarModels } from './game/carLoader.js';

// Загружаем модели с таймаутом 5 секунд. Если не успели — стартуем без них.
const MODEL_TIMEOUT = 5000;

function startGame() {
  const game = new Game(document.getElementById('scene'));
  game.start();
  window.__game = game;
}

Promise.race([
  loadCarModels().then((ok) => {
    if (ok) console.log('[main] External car models ready');
  }),
  new Promise((resolve) => setTimeout(resolve, MODEL_TIMEOUT))
]).catch((e) => {
  console.warn('[main] Car model loading failed:', e.message);
}).finally(() => {
  startGame();
});
