export function localize(source, dictionary) {
  const escape = phrase => phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const phrases = Object.keys(dictionary).sort((a,b)=>b.length-a.length).map(escape);
  return source.replace(new RegExp(phrases.join('|'),'gu'),phrase=>dictionary[phrase]);
}
