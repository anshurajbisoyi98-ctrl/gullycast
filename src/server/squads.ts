/** Invented teams and players, so the demo borrows nobody's name. The last six of each bowl. */
export const SQUADS: Record<string, string[]> = {
  'Bandra Breakers': ['Arnav Kelkar', 'Rohit Bapat', 'Kabir Merchant', 'Devang Salvi', 'Imaad Shirazi', 'Nihal Rege', 'Farhan Lokhande', 'Yug Gokhale', 'Omkar Dalvi', 'Samar Vaidya', 'Tejas Mhatre'],
  'Chepauk Chargers': ['Karthik Elango', 'Vikram Sethuraman', 'Adithya Narayan', 'Praveen Murugan', 'Joel Fernando', 'Sanjay Varadan', 'Harish Thangavel', 'Naveen Pillai', 'Bharath Selvam', 'Rizwan Khader', 'Dinesh Kannan'],
};
export const bowlersOf = (team: string) => SQUADS[team].slice(5);
export const keeperOf = (team: string) => SQUADS[team][4];
export const ALL_PLAYERS = Object.values(SQUADS).flat();
