export const arabicHadithNumber = (value: string) =>
  value
    .replace(/(?<=[0-9٠-٩۰-۹])[a-z]+/gi, (suffix) =>
      suffix
        .toLowerCase()
        .replace(
          /[a-z]/g,
          (letter) => "أبجدهوزحطيكلمنسعفصقرشتثخذضظغ"[letter.charCodeAt(0) - 97],
        ),
    )
    .replace(/\d/g, (n) => String.fromCharCode(1632 + Number(n)));
