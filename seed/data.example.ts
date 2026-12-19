// Copy to seed/data.ts and fill in. `photo` = file name in seed/photos/ without .jpg.
export type P = { name: string; nick?: string; photo?: string }
export const PEOPLE: Record<string, P> = {
  ana: { name: 'Ana Pérez', nick: 'Anita', photo: 'ana-perez' },
  beto: { name: 'Beto Gómez' },
}
export const CATEGORIES: { name: string; description: string; nominees: string[] }[] = [
  { name: 'Premio ejemplo', description: 'Para el que…', nominees: ['ana', 'beto'] },
]
