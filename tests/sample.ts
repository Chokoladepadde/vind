import { emptyDraft, type Draft } from '../src/core/profile';

export const NOW = '2027-01-06'; // a Wednesday
// An invented runner
export const draft = (x: Partial<Draft> = {}): Draft => ({
  ...emptyDraft(NOW), race: 'Spring Marathon', date: '2027-05-16', goalDistance: 'Marathon', goalTime: '3:20:00',
  level: 'Advanced', raceDistance: 'Half marathon', raceTime: '1:35:00', raceDate: '2026-10-04', weeklyKm: '50', injuryFrequency: 'Sometimes', injuryAreas: ['Knee'], runDays: 5, tracking: 'I log runs myself', ...x,
});
