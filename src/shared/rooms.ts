/** Fielding positions, because everyone in a room is standing in the same place. Room 13 is Cow Corner 2. */
const PLACES = ['Cow Corner', 'Silly Point', 'Long On', 'Deep Cover', 'Third Man', 'Short Leg', 'Fine Leg', 'Slip Cordon', 'Mid Wicket', 'Long Off', 'Square Leg', 'Gully'];
export const roomName = (room: number) => { const round = Math.floor((room - 1) / PLACES.length); return PLACES[(room - 1) % PLACES.length] + (round ? ` ${round + 1}` : ''); };
export const MAX_ROOMS = 5000;
