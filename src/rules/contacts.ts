/**
 * Real names and phones of people in procedures. They live only in data/raw (never in git, never on the page).
 * Without them every procedure uses roles ("קצין הרכב", "הנציג של חצב").
 */
export interface Person {
  name: string;
  phone?: string;
}
export interface PrivateContacts {
  vehicle_officer?: string; // employee cars
  test_drive_approver?: string; // test drive: day-shift approval
  test_drive_cc?: string; // test drive: always in CC
  winter_check_van_coordinator?: string; // winter check for companies
  hatzav_whatsapp?: Person; // Saturday tyres: WhatsApp the order photo
  rongad_staff?: Person[]; // supplier Rongad
}

export const withName = (role: string, name?: string) => (name ? `${role} (${name})` : role);
