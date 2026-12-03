function approvedSpelling(arabic: string, english?: string | null) {
	if (arabic === 'المباركفوري' && (!english || english === 'Mubarakpūri')) return 'Mubārakpūrī';
	return english;
}

export default { approvedSpelling };
