// Households printed on their own last page of the AR (Ozamiz, Prov, Cong) PDFs,
// in this order, even when no one in the family is an AP member.
const PRINT_LAST_HOUSEHOLD_IDS = [
  167448, // MANINGCOL - Engr Rito
  167449, // MANINGCOL - Mam Carol
  167450 // AGUADA - HSO Staff
]

/** 0 = normal household; 1, 2, ... = position at the end of the list. */
export const printLastRank = (householdId: number | string) =>
  PRINT_LAST_HOUSEHOLD_IDS.indexOf(Number(householdId)) + 1
