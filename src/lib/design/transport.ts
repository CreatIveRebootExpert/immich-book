import type { TravelMode } from "../book/trip";
import type { Art, ArtPart } from "./ornaments";

/*
 * Icons der Verkehrsmittel, selbst gezeichnet auf 24 × 24. Sie stehen im Ornament-Katalog und gelten so
 * im Assistenten, im Editor und im Druck. Ohne Beschriftung müssen sie sich am Umriss unterscheiden.
 */
const line = (d: string, stroke = 1.8): ArtPart => ({ d, stroke });
const area = (d: string): ArtPart => ({ d, evenodd: true });
const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const icon = (name: string, ...parts: ArtPart[]): Art => ({ name, w: 24, h: 24, parts });

const ICONS: Record<TravelMode, Art> = {
  foot: icon("Zu Fuß", area(circle(13.6, 3.6, 2.1)), line("M12.6 8L11 14.2L14.6 17L15.8 21.8M11 14.2L9.4 18L6.2 21.6M12.6 8L8.4 10.2L7.6 13.6M12.6 8L15 11.4L18.2 12.4", 2)),
  bike: icon("Fahrrad", line(`${circle(5.4, 16, 4.1)}${circle(18.6, 16, 4.1)}`, 1.6), line("M5.4 16L9 9.4H15.8L11.6 16ZM8.2 7.4L11.6 16M18.6 16L15.2 6.2H17.6M6.8 7.4H9.8", 1.6)),
  motorcycle: icon("Motorrad", line(`${circle(5, 16.8, 3.2)}${circle(19, 16.8, 3.2)}`, 2.2), area("M1.8 9.6H9.4L11.4 8.2H15.6L17 11.6L14 17H9.6A4.8 4.8 0 0 0 5 12.1C3.6 11.8 2.4 10.9 1.8 9.6Z"), line("M19 16.8L15.2 5.6H12.6")),
  car: icon("Auto", area("M1.6 16.6V13.2C1.6 11.9 2.4 11.1 3.6 10.9L6 10.5L8.1 7.2C8.7 6.3 9.5 5.9 10.5 5.9H14.6C15.6 5.9 16.4 6.3 17 7.1L19.4 10.4C21.4 10.8 22.4 11.8 22.4 13.6V16.6H20.6A3 3 0 0 0 14.6 16.6H9.4A3 3 0 0 0 3.4 16.6ZM8.4 10.4H11.9V7.7H10.5C10 7.7 9.7 7.9 9.4 8.4ZM13.5 10.4H17.2L15.6 8.2C15.3 7.8 15 7.7 14.6 7.7H13.5Z"), area(`${circle(6.4, 16.8, 2)}${circle(17.6, 16.8, 2)}`)),
  bus: icon("Bus", area("M1.4 17.2V6.6C1.4 5.3 2.2 4.5 3.5 4.5H19.6C20.7 4.5 21.4 5.1 21.6 6.2L22.6 11.6V17.2H20.4A2.9 2.9 0 0 0 14.6 17.2H9.4A2.9 2.9 0 0 0 3.6 17.2ZM3.4 6.7V10.8H7.4V6.7ZM9.2 6.7V10.8H13.2V6.7ZM15 6.7V10.8H20.3L19.6 6.7Z"), area(`${circle(6.5, 17.4, 1.9)}${circle(17.5, 17.4, 1.9)}`)),
  train: icon("Bahn", area(`M8.6 2H15.4C17.9 2 19.4 3.5 19.4 6V14.4C19.4 16.4 18 17.8 16 17.8H8C6 17.8 4.6 16.4 4.6 14.4V6C4.6 3.5 6.1 2 8.6 2ZM6.8 6.2V10.6H17.2V6.2C17.2 5.4 16.8 5 16 5H8C7.2 5 6.8 5.4 6.8 6.2Z${circle(8.4, 14.2, 1.3)}${circle(15.6, 14.2, 1.3)}`), line("M8 19.2L5.6 22.4M16 19.2L18.4 22.4M7.4 20.8H16.6", 1.6)),
  cablecar: icon("Seilbahn", line("M1.6 5.8L22.4 1.8", 1.6), line("M12 4V9.4", 1.6), area("M6.2 9H17.8C19.2 9 20 9.8 20.2 11.2L20.8 17.4C21 20 19.8 21.8 17.4 21.8H6.6C4.2 21.8 3 20 3.2 17.4L3.8 11.2C4 9.8 4.8 9 6.2 9ZM5.8 11.2L5.3 15.8H11V11.2ZM13 11.2V15.8H18.7L18.2 11.2Z")),
  ship: icon("Schiff", area("M10.4 1.8H13.6V4.4H17.2V9.2L20.8 10.5C21.5 10.8 21.7 11.3 21.5 12L19.6 18.2C18.6 18.2 17.8 17.8 17 17.2C15.4 18.5 13.6 18.5 12 17.2C10.4 18.5 8.6 18.5 7 17.2C6.2 17.8 5.4 18.2 4.4 18.2L2.5 12C2.3 11.3 2.5 10.8 3.2 10.5L6.8 9.2V4.4H10.4ZM8.8 6.4V8.5L12 7.3L15.2 8.5V6.4Z"), line("M2 21.2C3.7 22.4 5.3 22.4 7 21.2C8.7 22.4 10.3 22.4 12 21.2C13.7 22.4 15.3 22.4 17 21.2C18.7 22.4 20.3 22.4 22 21.2", 1.5)),
  plane: icon("Flugzeug", area("M12 1.4C13 1.4 13.7 2.5 13.7 4V8.8L22.4 14V16.2L13.7 13.6V18.6L16.2 20.6V22.4L12 21.2L7.8 22.4V20.6L10.3 18.6V13.6L1.6 16.2V14L10.3 8.8V4C10.3 2.5 11 1.4 12 1.4Z")),
};
export const transportId = (mode: TravelMode) => `transport-${mode}`;
export const transportArt = (mode: TravelMode) => ICONS[mode];
export const TRANSPORT: Record<string, Art> = Object.fromEntries(Object.entries(ICONS).map(([mode, art]) => [transportId(mode as TravelMode), art]));
