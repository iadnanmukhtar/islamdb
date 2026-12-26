// Shared by the admin Revise action and the skill's read-only prompt helper.
export const revisionRules = String.raw`
Check who speaks throughout the entire report, including nested chains (Mujtaba 3), mid-paragraph quotations and later attribution. Mark only the Prophet's actual speech. Leave uncertain attribution plain. Keep narrator comments, variants and repetition counts outside his speech. Separate speaker turns, introductions, recitations, meanings and responses with exactly two newline characters (\n\n). Close and reopen Markdown emphasis within each paragraph. Avoid leading list dashes and duplicated notes.

Recited dhikr and dua (Abu Dawud 832 layout)
For recited words only, these rules take precedence over ordinary transliteration, italics and paragraph rules in both body and notes. Include short invocations, calls and replies, repeated words and variants in order. A mention of praying or remembering Allah without quoted words needs no added formula. Keep instructions such as "Say", circumstances, promises, actions and variant explanations separate from the formula.
Place the vocalized Arabic in its own paragraph. At the corresponding point in English give the vocalized ALA-LC transliteration first, followed immediately in the next paragraph by its full English meaning in italic parentheses. Match the supplied Arabic word for word, including pronouns, divine attributes and repetitions. Use ā ī ū, ʿ for ع, ʾ for hamzah, ḥ ṣ ḍ ṭ ẓ, doubled consonants for shaddah and voiced grammatical endings. Use allāhumma for اللَّهُمَّ. Never copy extra words from an example.
For a prayer spoken or taught by the Prophet ﷺ, including a practice explicitly attributed to him later (all three prayers in Abu Dawud 5090), use ***…*** for both Arabic and transliteration and *(…)* for the meaning. Use asterisks for Prophetic speech. Keep closing quotes inside the final emphasis. Example Arabic:

قَالَ: *«قُلِ:*

***اللَّهُمَّ ارْحَمْنِي وَارْزُقْنِي وَعَافِنِي وَاهْدِنِي»***.

Example English:

He said, *"Say:*

***allāhumma irḥamnī wa-urzuqnī wa-ʿāfinī wa-ihdinī***

*(O Allah, have mercy on me, provide for me, grant me well-being, and guide me.)"*

For a formula attributed only to another speaker use **…** for Arabic and transliteration and _(…)_ for its meaning. Never combine bold asterisks with underscores. Keep Quran recited as dua outside Prophetic italics, retaining verse marks and citation. Check each pair for omissions or duplicated glosses before returning JSON.`;

export function checkRevisionMarkup(fields: string[]) {
  if (fields.some(text => /\*\*_|_\*\*/.test(text)))
    throw new Error("Hadith revision contains mixed asterisks and underscores. Please retry.");
}
