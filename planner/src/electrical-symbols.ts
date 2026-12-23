import type { Insert } from './wall-set';

// Plan view, 24 × 24. Use the same stroked paths in the editor and on rotated PDF pages.
const contact = 'M 10 16 C 10 21 3 21 3 16 C 3 11 10 11 10 16 Z ';
const common = 'M 15.5 12 C 15.5 16.7 8.5 16.7 8.5 12 C 8.5 7.3 15.5 7.3 15.5 12 Z ';
const spur = 'M 14.5 9.5 L 21 3 L 21 8 M 9.5 14.5 L 3 21 L 3 16 ';
const data = 'M 3 5 L 21 5 L 12 20 Z ';
export const electricalSymbols:Record<Insert|'HDMI'|'USB-C',string>={
  'HDMI':'M 3 6 L 21 6 L 21 13 L 17 18 L 7 18 L 3 13 Z M 7 11 L 17 11',
  'USB-C':'M 8 6 L 16 6 C 24 6 24 18 16 18 L 8 18 C 0 18 0 6 8 6 Z M 8 12 L 16 12',
  'Jednobiegunowy':contact+'M 9 13.5 L 20 2.5 L 20 8',
  'Świecznikowy':contact+'M 9 13.5 L 20 2.5 L 20 8 M 14 8.5 L 14 2.5',
  'Schodowy':common+spur,
  'Schodowy podwójny':common+spur+'M 17 7 L 17 2 M 7 17 L 7 22',
  'Krzyżowy':common+spur+'M 9.5 9.5 L 3 3 L 8 3 M 14.5 14.5 L 21 21 L 16 21',
  'Przycisk chwilowy':common+'M 12 8.5 L 12 3 M 6 3 L 18 3',
  'Roletowy':common+'M 12 8.5 L 12 2 M 8 6 L 12 2 L 16 6 M 12 15.5 L 12 22 M 8 18 L 12 22 L 16 18',
  'Gniazdo 230 V':'M 2 17 L 22 17 M 4 17 C 4 6 20 6 20 17 M 12 3 L 12 9 M 6 9 L 18 9',
  'RJ45':data+'M 6 10 L 18 10',
  'Podwójne RJ45':data+'M 6 10 L 18 10 M 12 5 L 12 20',
  'TV / SAT':'M 2 5 L 12 12 L 22 5 M 12 12 L 12 21 M 6 21 L 18 21 M 12 12 L 12 3',
  'USB':'M 12 22 L 12 2 L 9 6 M 12 2 L 15 6 M 12 18 L 5 12 L 5 8 M 12 15 L 19 9 L 19 6 M 17 6 L 21 6 M 3 8 L 7 8',
  'Zaślepka':'M 5 5 L 19 5 L 19 19 L 5 19 Z',
  'Inny osprzęt':'M 4 12 L 7 12 M 10 12 L 14 12 M 17 12 L 20 12',
};
