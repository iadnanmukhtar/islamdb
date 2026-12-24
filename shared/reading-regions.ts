import { riwayat, type Riwayah } from "./riwayat.js";

function narrator(id: Riwayah, arabic: string) {
  const [, , name, teacher] = riwayat.find(row => row[1] === id)!;
  return { id, name, arabic, teacher };
}

export const standard = narrator("hafs", "حَفْصٌ");
export const regions = [
  { name: "Madinah", arabic: "الْمَدِينَةُ", teachers: [
    { name: "Nāfiʿ", arabic: "نَافِعٌ", readings: [narrator("qalun", "قَالُونُ"), narrator("warsh", "وَرْشٌ")] },
    { name: "Abū Jaʿfar", arabic: "أَبُو جَعْفَرٍ", readings: [narrator("ibn-wardan", "اِبْنُ وَرْدَانَ"), narrator("ibn-jammaz", "اِبْنُ جَمَّازٍ")] },
  ] },
  { name: "Makkah", arabic: "مَكَّةُ", teachers: [
    { name: "Ibn Kathīr", arabic: "اِبْنُ كَثِيرٍ", readings: [narrator("bazzi", "الْبَزِّيُّ"), narrator("qunbul", "قُنْبُلٌ")] },
  ] },
  { name: "Basrah", arabic: "الْبَصْرَةُ", teachers: [
    { name: "Abū ʿAmr", arabic: "أَبُو عَمْرٍو", readings: [narrator("duri-abu-amr", "الدُّورِيُّ"), narrator("susi", "السُّوسِيُّ")] },
    { name: "Yaʿqūb", arabic: "يَعْقُوبُ", readings: [narrator("ruways", "رُوَيْسٌ"), narrator("rawh", "رَوْحٌ")] },
  ] },
  { name: "Damascus", arabic: "دِمَشْقُ", teachers: [
    { name: "Ibn ʿĀmir", arabic: "اِبْنُ عَامِرٍ", readings: [narrator("hisham", "هِشَامٌ"), narrator("ibn-dhakwan", "اِبْنُ ذَكْوَانَ")] },
  ] },
  { name: "Kufah", arabic: "الْكُوفَةُ", teachers: [
    { name: "ʿĀṣim", arabic: "عَاصِمٌ", readings: [standard, narrator("shubah", "شُعْبَةُ")] },
    { name: "Ḥamzah", arabic: "حَمْزَةُ", readings: [narrator("khalaf-hamzah", "خَلَفٌ"), narrator("khallad", "خَلَّادٌ")] },
    { name: "al-Kisāʾī", arabic: "الْكِسَائِيُّ", readings: [narrator("abu-al-harith", "أَبُو الْحَارِثِ"), narrator("duri-kisai", "الدُّورِيُّ")] },
    { name: "Khalaf al-ʿĀshir", arabic: "خَلَفٌ الْعَاشِرُ", readings: [narrator("ishaq", "إِسْحَاقُ"), narrator("idris", "إِدْرِيسُ")] },
  ] },
];
