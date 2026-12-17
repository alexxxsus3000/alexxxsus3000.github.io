// js/config.js
export const CONFIG = {
  imagesFolder: "assets/images/splashGenshin/webp", // Меняешь только эту строку для другой вселенной
  bubbleFolder: "assets/images/bubble",             // Папка со слоем пузыря
  manifestPath: "data/characters.json",
  firebaseDbUrl: "https://quizbubbles-3fac9-default-rtdb.europe-west1.firebasedatabase.app",
  charactersPath: "characters",
  statsPath: "stats",
  submissionsPath: "submissions"
};

export const GAME_CONFIG = {
  overlayBubbleSrc: "assets/images/bubble/bubble.png",
  bgMusicSrc: "assets/music/BubbleGround.mp3",
  popSoundSrc: "assets/sounds/popBubble.mp3",
  speedSteps: [1, 1.25, 1.5, 1.75, 2, 0.5, 0.75],
  sessionBackupKey: "bubblequiz_session_backup_v1",
  swipeCancelThresholdPx: 10,
  maxBubblesOnScreen: 8,
  maxMisses: 3
};
