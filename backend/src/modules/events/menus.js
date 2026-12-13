// Event types and suggested menus for marquees / caterers (decided 2026-12-13).
//
// Marquees use their own food categories (qorma and salan, biryani and pulao, Chinese,
// starters, tikka and kababs, naan and roti, mithai and desserts, raita and salad,
// beverages), different from the restaurant categories. Each event type has a typical
// Pakistani menu. `perGuest` = servings of that dish per guest, so the food plan follows
// the guest count (change list item 45): 500 guests x 0.6 = 300 servings of biryani.

export const EVENT_TYPES = [
  { type: 'MEHNDI', label: 'Mehndi / Mayun' },
  { type: 'BARAAT', label: 'Baraat' },
  { type: 'WALIMA', label: 'Walima' },
  { type: 'NIKAH', label: 'Nikah' },
  { type: 'ENGAGEMENT', label: 'Engagement (mangni)' },
  { type: 'BIRTHDAY', label: 'Birthday' },
  { type: 'AQIQA', label: 'Aqiqa' },
  { type: 'CORPORATE', label: 'Corporate dinner' },
  { type: 'CONFERENCE', label: 'Conference / seminar' },
  { type: 'EDUCATIONAL', label: 'Educational (convocation, school or college function)' },
  { type: 'GOVERNMENT', label: 'Government function' },
  { type: 'RELIGIOUS', label: 'Religious gathering (Milad, Iftar dinner, Quran khwani)' },
  { type: 'CHARITY', label: 'Charity dinner' },
  { type: 'OTHER', label: 'Other event' },
];

// Event category names (created by migration 20261213120000_change_list_dec13)
export const EVENT_CATEGORIES = {
  CURRY: 'Qorma and salan',
  RICE: 'Biryani and pulao',
  CHINESE: 'Chinese food',
  STARTERS: 'Starters and snacks',
  BBQ: 'Tikka and kababs',
  BREAD: 'Naan and roti',
  SWEETS: 'Mithai and desserts',
  SALAD: 'Raita and salad',
  DRINKS: 'Beverages',
};

const d = (name, group, perGuest) => ({ name, category: EVENT_CATEGORIES[group], perGuest });

export const EVENT_MENUS = {
  MEHNDI: [d('Chicken biryani', 'RICE', 0.6), d('Chicken karahi', 'CURRY', 0.5), d('Seekh kabab', 'BBQ', 0.4), d('Naan', 'BREAD', 1), d('Samosa and pakora', 'STARTERS', 0.5), d('Gajar ka halwa', 'SWEETS', 0.4), d('Raita and salad', 'SALAD', 0.5), d('Cold drinks', 'DRINKS', 1)],
  BARAAT: [d('Mutton qorma', 'CURRY', 0.6), d('Chicken pulao', 'RICE', 0.7), d('Chicken tikka', 'BBQ', 0.5), d('Roghni naan', 'BREAD', 1), d('Chicken manchurian and fried rice', 'CHINESE', 0.3), d('Fish pakora', 'STARTERS', 0.4), d('Zarda and kheer', 'SWEETS', 0.6), d('Raita and salad', 'SALAD', 0.5), d('Cold drinks and water', 'DRINKS', 1)],
  WALIMA: [d('Beef qorma', 'CURRY', 0.6), d('Chicken biryani', 'RICE', 0.7), d('Chicken tikka and boti', 'BBQ', 0.4), d('Naan', 'BREAD', 1), d('Chicken chowmein', 'CHINESE', 0.3), d('Kheer and firni', 'SWEETS', 0.6), d('Raita and salad', 'SALAD', 0.5), d('Cold drinks and water', 'DRINKS', 1)],
  NIKAH: [d('Chicken biryani', 'RICE', 0.8), d('Mutton qorma', 'CURRY', 0.5), d('Naan', 'BREAD', 0.8), d('Mithai', 'SWEETS', 0.5), d('Cold drinks', 'DRINKS', 1)],
  ENGAGEMENT: [d('Chicken karahi', 'CURRY', 0.5), d('Chicken pulao', 'RICE', 0.6), d('Chicken cheese sticks and samosa', 'STARTERS', 0.5), d('Chicken chowmein', 'CHINESE', 0.4), d('Naan', 'BREAD', 0.8), d('Custard and trifle', 'SWEETS', 0.5), d('Cold drinks', 'DRINKS', 1)],
  BIRTHDAY: [d('Sandwiches and samosa', 'STARTERS', 0.8), d('Chicken chowmein', 'CHINESE', 0.6), d('Chicken biryani', 'RICE', 0.5), d('Cake and desserts', 'SWEETS', 1), d('Juices and cold drinks', 'DRINKS', 1)],
  AQIQA: [d('Mutton qorma', 'CURRY', 0.7), d('Chicken biryani', 'RICE', 0.7), d('Naan', 'BREAD', 1), d('Zarda', 'SWEETS', 0.5), d('Raita and salad', 'SALAD', 0.5), d('Cold drinks', 'DRINKS', 0.8)],
  CORPORATE: [d('Chicken tikka bites', 'STARTERS', 0.6), d('Chicken manchurian and fried rice', 'CHINESE', 0.5), d('Chicken karahi', 'CURRY', 0.5), d('Chicken biryani', 'RICE', 0.5), d('Naan', 'BREAD', 0.6), d('Desserts', 'SWEETS', 0.5), d('Cold drinks and water', 'DRINKS', 1)],
  CONFERENCE: [d('Tea snacks (sandwiches, cookies)', 'STARTERS', 1), d('Chicken biryani', 'RICE', 0.7), d('Chicken qorma', 'CURRY', 0.4), d('Naan', 'BREAD', 0.5), d('Desserts', 'SWEETS', 0.4), d('Tea, juices and water', 'DRINKS', 1)],
  EDUCATIONAL: [d('Chicken biryani', 'RICE', 0.8), d('Samosa and sandwiches', 'STARTERS', 0.6), d('Desserts', 'SWEETS', 0.5), d('Juices and cold drinks', 'DRINKS', 1)],
  GOVERNMENT: [d('Mutton qorma', 'CURRY', 0.5), d('Chicken biryani', 'RICE', 0.6), d('Chicken tikka', 'BBQ', 0.4), d('Naan', 'BREAD', 0.8), d('Chicken chowmein', 'CHINESE', 0.3), d('Kheer', 'SWEETS', 0.5), d('Raita and salad', 'SALAD', 0.4), d('Cold drinks and water', 'DRINKS', 1)],
  RELIGIOUS: [d('Chicken biryani', 'RICE', 0.8), d('Chicken qorma', 'CURRY', 0.4), d('Naan', 'BREAD', 0.6), d('Pakora, samosa and fruit chaat', 'STARTERS', 0.6), d('Kheer', 'SWEETS', 0.5), d('Rooh Afza and water', 'DRINKS', 1)],
  CHARITY: [d('Chicken biryani', 'RICE', 0.7), d('Chicken qorma', 'CURRY', 0.5), d('Naan', 'BREAD', 0.8), d('Kheer', 'SWEETS', 0.4), d('Cold drinks and water', 'DRINKS', 1)],
  OTHER: [d('Chicken biryani', 'RICE', 0.6), d('Chicken qorma', 'CURRY', 0.5), d('Naan', 'BREAD', 0.8), d('Samosa', 'STARTERS', 0.4), d('Desserts', 'SWEETS', 0.5), d('Cold drinks', 'DRINKS', 1)],
};

/** Suggested plan for an event: [{ name, category, perGuest, plannedServings }] */
export function suggestedMenu(eventType, expectedGuests) {
  return (EVENT_MENUS[eventType] ?? EVENT_MENUS.OTHER).map((dish) => ({ ...dish, plannedServings: Math.max(1, Math.ceil(expectedGuests * dish.perGuest)) }));
}
