// Поиск, который понимает номер так, как его набирают люди: русскими буквами, в русской раскладке,
// с пробелом или без нулей. Сумму можно ввести с пробелами и без них.
(function (Trace) {
  const LOOKS = {
    а: 'a',
    в: 'b',
    е: 'e',
    ё: 'e',
    к: 'k',
    м: 'm',
    н: 'h',
    о: 'o',
    р: 'p',
    с: 'c',
    т: 't',
    у: 'y',
    х: 'x'
  };
  const KEYS = Object.fromEntries(
    [...'йцукенгшщзфывапролдячсмить'].map((letter, i) => [letter, 'qwertyuiopasdfghjklzxcvbnm'[i]])
  );
  const swap = (text, map) => text.toLowerCase().replace(/[а-яё]/g, (letter) => map[letter] ?? letter);

  // Русские буквы, похожие на латинские, считаются одинаковыми: «АСС0223» и «ACC0223».
  const fold = (text) => swap(text, LOOKS);
  // То же слово, если забыли переключить раскладку: «ФСС0223» вместо «ACC0223».
  const forms = (text) => [...new Set([fold(text), swap(text, KEYS)])];

  // Сумма целиком: «683000», «683 000» или «683 000 ₸».
  function sumOf(query) {
    const text = query.replace(/₸|тенге|тг\.?/gi, '').trim();
    return /^(\d+|\d{1,3}(\s\d{3})+)([.,]\d{1,2})?$/.test(text)
      ? Number(text.replace(/\s/g, '').replace(',', '.'))
      : null;
  }

  // Ищет по словам: «ACC0217 → ACC0223» находит операцию между этими счетами.
  function matcher(query) {
    const words = query
        .split(/[\s→]+/)
        .filter(Boolean)
        .map(forms),
      sum = sumOf(query);
    const onlySum = sum !== null && (/\s/.test(query.trim()) || /[₸т]/i.test(query));
    return (text, ...sums) => {
      if (sum !== null && sums.includes(sum)) return true;
      if (onlySum) return false;
      const low = fold(text);
      return words.every((word) => word.some((form) => low.includes(form)));
    };
  }

  // Номера, которые подходят к набранному: целиком в любом регистре, без нулей («ACC223») или одни цифры («223»).
  function findIds(typed, ids) {
    const list = [...ids],
      squeeze = (text) => text.replace(/[\s-]/g, '');
    if (list.includes(typed)) return [typed];
    const wanted = forms(squeeze(typed)),
      whole = list.filter((id) => wanted.includes(squeeze(fold(id))));
    if (whole.length) return whole;
    const cut = (text) => /^(\D*)0*(\d+)$/.exec(text)?.slice(1),
      parts = wanted.map(cut).filter(Boolean);
    return list.filter((id) => {
      const own = cut(squeeze(fold(id)));
      return own && parts.some(([letters, digits]) => digits === own[1] && (!letters || letters === own[0]));
    });
  }

  Trace.search = { matcher, findIds };
})((globalThis.Trace ??= {}));
