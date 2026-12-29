// Provider language metadata is untrusted and often contains names or ISO codes.
// Unknown or mixed-language items cannot satisfy a single-language filter.
const aliases: Record<string,string> = {
  en:'en',eng:'en',english:'en',
  hi:'hi',hin:'hi',hindi:'hi','हिन्दी':'hi','हिंदी':'hi',
  gu:'gu',guj:'gu',gujarati:'gu','ગુજરાતી':'gu',
  bn:'bn',bengali:'bn',bangla:'bn',mr:'mr',marathi:'mr',
  ta:'ta',tamil:'ta',te:'te',telugu:'te',kn:'kn',kannada:'kn',
  ml:'ml',malayalam:'ml',pa:'pa',punjabi:'pa',ur:'ur',urdu:'ur',
  or:'or',odia:'or',assamese:'as',as:'as',
};
export function discoveryLanguages(values: string[]): string[] {
  const found = new Set<string>();
  for (const value of values) {
    for (const part of value.toLowerCase().split(/[,;/|+&]+/).map(x=>x.trim()).filter(Boolean)) {
      if (part==='bilingual' || part==='english hindi' || part==='hindi english') { found.add('en'); found.add('hi'); }
      else found.add(aliases[part] || 'unknown');
    }
  }
  return [...found];
}
export function matchesDiscoveryLanguage(requested: string | null | undefined, values: string[], title: string): boolean {
  if (!requested) return true;
  const target = requested.toLowerCase();
  const languages = discoveryLanguages(values);
  if (target==='bilingual') return languages.length===2 && languages.includes('en') && languages.includes('hi');
  const code = aliases[target];
  if (!code || languages.length!==1 || languages[0]!==code) return false;
  // Reject visibly conflicting scripts even when a provider labels an item English.
  if (code==='en' && /[\u0900-\u0dff\u0600-\u06ff\u0980-\u09ff]/u.test(title)) return false;
  if (code==='hi' && /[\u0980-\u0dff\u0600-\u06ff]/u.test(title)) return false;
  return true;
}
