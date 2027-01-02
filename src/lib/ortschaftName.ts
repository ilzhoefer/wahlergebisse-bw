/** What is in an election's title in front of the place: "Ortschaftsratswahl", often misspelt
 * ("Ortschatsrat"), "Wahl des", "OR-Wahl", "Kommunalwahl 2019 -" … */
const BEFORE =
	/^(o\S*(rat(s|es)?|räte|rats?wahl(en)?|schaft|ortsteil)|ortswahl|ortschaftswahl|ortsteil|(kommunal|neu|test)?wahl(en)?|nacherfassung|des|der|zum|or|orw|ov|ot|or-wahl(en)?|bezirksbeir\S*)(?=[\s-]|$)/i;
/** "2024", "9.6.2024", "26.05." */
const DATES = /(^|\s)(am\s+)?(\d{1,2}\.\s?\d{1,2}\.\s?((19|20)\d\d)?|(19|20)\d\d)(?=[\s-]|$)/g;
/** "004-04 Musterdorf": the number of a Wahlbezirk. */
const NUMBER = /^\d{3}-\d{2}\s+/;

function placeIn(s: string): string {
	let rest = s.replace(NUMBER, '').replace(DATES, ' ');
	for (let before = ''; before !== rest;) {
		before = rest;
		rest = rest
			.replace(/^[\s:,-]+|[\s:,-]+$/g, '')
			.replace(BEFORE, '')
			.replace(/([,\s]+(wahl|test)|\s+\(nacherfassung\)|\s+- (\d+|stadt .*))$/i, '')
			.replace(/^\((.*)\)$/, '$1');
	}
	return rest;
}

/**
 * The Ortschaft an Ortschaftsratswahl was held in, from its title: "Ortschaftsratswahl Musterdorf 2024 -
 * Ortschaft Musterdorf". The part behind the last dash is the area counted, in many Gemeinden the whole
 * Gemeinde, so it only helps where the title doesn't name the place or abbreviates it.
 */
export function ortschaftName(title: string, cityName: string): string {
	const city = cityName.split(',')[0];
	const at = title.lastIndexOf(' - ');
	const [election, area] = at < 0 ? [title, ''] : [title.slice(0, at), title.slice(at + 3)];
	const place = placeIn(election).replace(` in ${city}`, '');
	const isAbbreviated = /\.-|^\S{1,3}\/\S{1,3}$/.test(place);
	if (place && !isAbbreviated) return place;
	return placeIn(area.replace(/^(Stadt|Gemeinde)\s+/, '')) || place || city;
}
