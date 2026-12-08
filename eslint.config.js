import js from '@eslint/js';
import globals from 'globals';

// a simulacao tem que ser deterministica, entao nada de random nem de relogio la dentro
const SIM_FORBIDDEN = [
  { object: 'Math', property: 'random', message: 'Use o RNG com seed de core/rng.js.' },
  { object: 'performance', property: 'now', message: 'A simulacao usa so o DT fixo.' },
  { object: 'Date', property: 'now', message: 'A simulacao usa so o DT fixo.' },
];

export default [
  { ignores: ['dist/', 'node_modules/'] },
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['tests/**/*.js', 'scripts/**/*.js', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/physics/**/*.js', 'src/ai/**/*.js', 'src/race/**/*.js', 'src/track/**/*.js'],
    rules: { 'no-restricted-properties': ['error', ...SIM_FORBIDDEN] },
  },
  {
    // a fisica so pode usar a parte de matematica do three
    files: ['src/physics/**/*.js'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: [{
          name: 'three',
          allowImportNames: ['Vector3', 'Quaternion', 'MathUtils'],
          message: 'physics/ so pode importar Vector3/Quaternion/MathUtils de three.',
        }],
      }],
    },
  },
  {
    // a IA so gera o input (igual o teclado). sem importar physics/ ela nao tem como
    // mexer na posicao ou velocidade do kart
    files: ['src/ai/**/*.js'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/physics/*', 'three', 'three/*'],
          message: 'ai/ so gera KartInput: nao importe physics/ nem three.',
        }],
      }],
    },
  },
  {
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
];
