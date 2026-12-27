// Создано командой npm run evaluate
(globalThis.Trace ??= {}).evaluation = {
  "months": 40,
  "operations": 40574,
  "rules": {
    "precision": 99.8,
    "recall": 96.3,
    "found": 3951,
    "missed": 150,
    "falseAlarm": 7
  },
  "model": {
    "precision": 59.7,
    "recall": 57.6,
    "found": 2362,
    "missed": 1739,
    "falseAlarm": 1596
  },
  "crypto": {
    "precision": 89.8,
    "recall": 61.8,
    "found": 212,
    "missed": 131,
    "falseAlarm": 24
  },
  "schemes": {
    "nightBurst": {
      "total": 605,
      "found": 604,
      "recall": 99.8
    },
    "splitting": {
      "total": 538,
      "found": 538,
      "recall": 100
    },
    "loop": {
      "total": 489,
      "found": 446,
      "recall": 91.2
    },
    "chain": {
      "total": 631,
      "found": 631,
      "recall": 100
    },
    "collector": {
      "total": 1326,
      "found": 1220,
      "recall": 92
    },
    "cardJump": {
      "total": 160,
      "found": 160,
      "recall": 100
    },
    "scatter": {
      "total": 352,
      "found": 352,
      "recall": 100
    }
  }
};
