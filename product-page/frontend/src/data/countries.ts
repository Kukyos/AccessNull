const codes = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const names = new Intl.DisplayNames(['en'], { type: 'region' });

export const countries = codes.map(c => [c, names.of(c) ?? c] as const).sort((a, b) => a[1].localeCompare(b[1]));

/** Nova's languages: the same codes as extension/background.js. */
/** What helps you: the same values as the database check (profiles.accessibility). Optional; Novella uses it only to set Nova up on a new computer. */
export const needs = [['blind', 'I can’t see the screen'], ['low_vision', 'I see the screen poorly'], ['limited_hands', 'Using a mouse or keyboard is hard'], ['hard_of_hearing', 'I hear poorly'], ['speech', 'Speaking clearly is hard'], ['memory_focus', 'Memory or focus is hard']] as const;

export const languages = [['en-IN', 'English'], ['hi-IN', 'Hindi'], ['ta-IN', 'Tamil'], ['kn-IN', 'Kannada'], ['te-IN', 'Telugu']] as const;
