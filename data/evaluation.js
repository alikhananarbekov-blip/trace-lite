// Создано командой npm run evaluate
(globalThis.Trace ??= {}).evaluation = {
  "months": 40,
  "operations": 38812,
  "rules": {
    "precision": 99.6,
    "recall": 91.6,
    "found": 3159,
    "missed": 291,
    "falseAlarm": 12
  },
  "model": {
    "precision": 65.1,
    "recall": 59.9,
    "found": 2065,
    "missed": 1385,
    "falseAlarm": 1106
  },
  "crypto": {
    "precision": 87.7,
    "recall": 68.6,
    "found": 164,
    "missed": 75,
    "falseAlarm": 23
  },
  "schemes": {
    "nightBurst": {
      "total": 605,
      "found": 604,
      "recall": 99.8
    },
    "splitting": {
      "total": 538,
      "found": 493,
      "recall": 91.6
    },
    "loop": {
      "total": 328,
      "found": 328,
      "recall": 100
    },
    "chain": {
      "total": 631,
      "found": 492,
      "recall": 78
    },
    "collector": {
      "total": 836,
      "found": 730,
      "recall": 87.3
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
