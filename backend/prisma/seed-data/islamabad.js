// Islamabad demo dataset for FoodRescue.
//
// ACADEMIC DEMO DATA — READ THIS:
//  - Organisation names are real, well-known Islamabad and Rawalpindi restaurants, hotels/venues
//    and NGOs, used ONLY to make the CSC336 project demo realistic. None of them is
//    affiliated with FoodRescue, and every listing, request, donation and rescue in
//    this database is SIMULATED.
//  - Locations are placed at sector / market level; coordinates are APPROXIMATE and
//    a branch may have moved or closed. Verify before relying on them.
//  - Organisations under an "invented names" comment below are generic names made up
//    for the demo (placed in real areas); they do not refer to any real business.
//  - All PEOPLE (account holders, volunteers), all FOOD LICENCE NUMBERS (IFA-DEMO-...)
//    and all phone numbers, including the NGO contact numbers shown in the public NGO
//    directory, are FICTIONAL. Phone numbers use the 0300-00xxxxx range on purpose so
//    they do not belong to anyone. They are NOT the real organisations' numbers.
//
// Who donates: only licensed food businesses (restaurants, and marquees / caterers /
// event venues). Households do not donate; they use the public NGO directory.
//
// The short demo logins (restaurant@, ngo@, volunteer@ ...) are attached to some of
// these organisations so the documented test accounts keep working.

// ---------------------------------------------------------------- restaurants (40)
// 35 desi restaurants (Islamabad and Rawalpindi: desi kitchens cook in large batches, so
// they have the most surplus) plus 4 bakeries and KFC. Names come from public food guides
// (Graana, Dawn, ProPakistani, Tribune, Foodpanda listings).
// [slug, name, area, address, status, menu style]
export const RESTAURANTS = [
  // ---- Islamabad desi (20)
  ['savour-foods', 'Savour Foods', 'Blue Area', 'Jinnah Avenue, Blue Area', 'VERIFIED', 'biryani'],
  ['usmania', 'Usmania Restaurant', 'Blue Area', 'Jinnah Avenue, Blue Area', 'VERIFIED', 'desi'],
  ['bundu-khan', 'Bundu Khan', 'Blue Area', 'Jinnah Avenue, Blue Area', 'VERIFIED', 'bbq'],
  ['tandoori', 'Tandoori Restaurant', 'Blue Area', 'Blue Area', 'VERIFIED', 'bbq'],
  ['chaman-biryani', 'Chaman Biryani', 'G-7', 'G-7/2, Blue Area', 'VERIFIED', 'biryani'],
  ['haleem-ghar', 'Haleem Ghar', 'G-7', 'Ginza Center, G-7/2, Blue Area', 'PENDING', 'nashta'],
  ['des-pardes', 'Des Pardes', 'Saidpur Village', 'Saidpur Village', 'VERIFIED', 'desi'],
  ['kabul-restaurant', 'Kabul Restaurant', 'F-7', 'Jinnah Super Market, F-7 Markaz', 'VERIFIED', 'afghan'],
  ['biryani-hut', 'Biryani Hut', 'F-7', 'Jinnah Super Market, F-7 Markaz', 'VERIFIED', 'biryani'],
  ['butt-karahi-f8', 'Butt Karahi Tikka F-8', 'F-8', 'F-8 Markaz', 'VERIFIED', 'bbq'],
  ['bismillah-tikka', 'Bismillah Tikka & Chargha', 'F-8', 'F-8/2 Market', 'VERIFIED', 'bbq'],
  ['dilli-darwaza', 'Dilli Darwaza (The Nihari Shop)', 'F-8', 'F-8/1', 'VERIFIED', 'nashta'],
  ['chatthas', "Chattha's", 'F-10', 'Tariq Market, F-10/2', 'VERIFIED', 'nashta'],
  ['student-biryani', 'Student Biryani F-10', 'F-10', 'F-10 Markaz', 'VERIFIED', 'biryani'],
  ['cheema-chattha', 'Cheema & Chattha', 'F-11', 'F-11/2', 'VERIFIED', 'desi'],
  ['jahangir-melody', 'Jahangir Restaurant (Melody)', 'G-6', 'Melody Food Park, G-6 Markaz', 'VERIFIED', 'desi'],
  ['galaxy-food', 'Galaxy Food Restaurant (Melody)', 'G-6', 'Melody Food Park, G-6 Markaz', 'PENDING', 'bbq'],
  ['chilman', 'Chilman Restaurant', 'G-9', 'Ramzan Plaza, G-9 Markaz', 'VERIFIED', 'desi'],
  ['karachi-naseeb-biryani', 'Karachi Naseeb Biryani', 'G-9', 'G-9 Markaz', 'VERIFIED', 'biryani'],
  ['habibi-i8', 'Habibi Restaurant I-8', 'I-8', 'I-8 Markaz', 'VERIFIED', 'bbq'],
  // ---- Rawalpindi desi (15)
  ['savour-foods-pindi', 'Savour Foods Rawalpindi', 'Stadium Road, Rawalpindi', 'Pindi Food Street, Cricket Stadium Road', 'VERIFIED', 'biryani'],
  ['butt-karahi-stadium', 'Butt Karahi Tikka Stadium Road', 'Stadium Road, Rawalpindi', 'Cricket Stadium Road, Shamsabad', 'VERIFIED', 'bbq'],
  ['habibi-pindi', 'Habibi Restaurant Rawalpindi', 'Stadium Road, Rawalpindi', 'Stadium Road', 'VERIFIED', 'bbq'],
  ['butt-karahi-saddar', 'Butt Karahi Saddar', 'Saddar, Rawalpindi', 'Saddar', 'VERIFIED', 'bbq'],
  ['monal-downtown', 'Monal Downtown', 'Saddar, Rawalpindi', 'Saddar', 'VERIFIED', 'desi'],
  ['lasania', 'Lasania Restaurant', 'Saddar, Rawalpindi', 'Main Murree Road, Saddar', 'VERIFIED', 'desi'],
  ['jazeera-foods', 'Jazeera Foods', 'Satellite Town, Rawalpindi', 'Commercial Market, Satellite Town', 'VERIFIED', 'desi'],
  ['refreshment-center', 'Refreshment Center', 'Satellite Town, Rawalpindi', 'Commercial Market Road, Satellite Town', 'VERIFIED', 'nashta'],
  ['kala-khan-nihari', 'Kala Khan Nihari', 'Kartarpura, Rawalpindi', 'Kartarpura Food Street', 'VERIFIED', 'nashta'],
  ['sufi-jee-nashta', 'Sufi Jee Nashta House', 'Kartarpura, Rawalpindi', 'Kartarpura Food Street', 'VERIFIED', 'nashta'],
  ['iqbal-tikka-house', 'Iqbal Tikka House', 'Kartarpura, Rawalpindi', 'Kartarpura, old city', 'VERIFIED', 'bbq'],
  ['tandoori-pwd', 'Tandoori Restaurant PWD', 'PWD, Rawalpindi', 'PWD Housing Society', 'VERIFIED', 'bbq'],
  ['bbq-tonight-bahria', 'BBQ Tonight Bahria Town', 'Bahria Town Phase 7', 'Food Street, Bahria Town Phase 7', 'VERIFIED', 'bbq'],
  ['amir-shinwari', 'Amir Shinwari Restaurant', 'Bahria Town Phase 4', 'Civic Centre, Bahria Town Phase 4', 'VERIFIED', 'afghan'],
  ['khiva-revolving', 'Khiva Revolving Restaurant', 'Bahria Town Phase 4', 'STS Mall, Civic Centre, Bahria Town Phase 4', 'VERIFIED', 'desi'],
  // ---- Bakeries and KFC (kept)
  ['burning-brownie', 'Burning Brownie', 'F-7', 'F-7/2', 'VERIFIED', 'bakery'],
  ['tehzeeb-bakers', 'Tehzeeb Bakers', 'Blue Area', 'Jinnah Avenue, Blue Area', 'VERIFIED', 'bakery'],
  ['rahat-bakers', 'Rahat Bakers', 'F-8', 'F-8 Markaz', 'VERIFIED', 'bakery'],
  ['kitchen-cuisine', 'Kitchen Cuisine', 'Blue Area', 'Blue Area', 'VERIFIED', 'bakery'],
  ['kfc-f7', 'KFC F-7', 'F-7', 'Jinnah Super Market, F-7 Markaz', 'VERIFIED', 'fastfood'],
];

// Restaurants whose food licence has expired (the admin cannot approve them until renewed)
export const EXPIRED_LICENCE = ['haleem-ghar'];

// ---------------------------------------------------------------- marquees / caterers (27)
// Hotels, banquet venues, marquees and caterers that cook for weddings, conferences and banquets
export const MARQUEES_CATERERS = [
  ['serena-hotel', 'Serena Hotel Islamabad', 'G-5', 'Khayaban-e-Suhrawardy, G-5', 'VERIFIED'],
  ['marriott-islamabad', 'Islamabad Marriott Hotel', 'F-5', 'Aga Khan Road, F-5', 'VERIFIED'],
  ['ramada-islamabad', 'Ramada by Wyndham Islamabad', 'Murree Road', 'Club Road, near Murree Road', 'VERIFIED'],
  ['islamabad-club', 'Islamabad Club', 'Murree Road', 'Murree Road', 'VERIFIED'],
  ['pak-china-centre', 'Pak-China Friendship Centre', 'Shakarparian', 'Garden Avenue, Shakarparian', 'VERIFIED'],
  ['jinnah-convention', 'Jinnah Convention Centre', 'G-5', 'Constitution Avenue, G-5', 'PENDING'],
  // invented names (generic), real areas
  ['park-road-banquet', 'Park Road Banquet Hall', 'Park Road (Chak Shahzad)', 'Park Road, Chak Shahzad', 'VERIFIED'],
  ['capital-banquet', 'Capital Banquet & Marquee', 'DHA Phase 2', 'GT Road entrance, DHA Phase 2', 'VERIFIED'],
  ['royal-taste-caterers', 'Royal Taste Caterers', 'G-11', 'G-11 Markaz', 'VERIFIED'],
  // E-11 / Main Margalla Road marquees (real names, from public wedding-venue listings)
  ['monal-marquee', 'Monal Marquee', 'E-11', 'Street 12, Main Service Road, E-11', 'VERIFIED'],
  ['aura-grande', 'Aura Grande Complex', 'E-11', 'Main Margalla Road, E-11/4', 'VERIFIED'],
  ['taj-marquee', 'Taj Marquee', 'E-11', 'Main Margalla Road, E-11/4', 'VERIFIED'],
  ['margalla-grande', 'Margalla Grande', 'E-11', 'Main Margalla Road, Golra NPF, E-11/4', 'VERIFIED'],
  ['paradise-marquee', 'Paradise Marquee', 'E-11', 'Main Margalla Road, E-11/4', 'PENDING'],
  // Islamabad Expressway marquees (real names)
  ['fortress-marquee', 'Fortress Marquee', 'Islamabad Expressway', 'Near Madina Town, Islamabad Expressway', 'VERIFIED'],
  ['empire-marquee', 'Empire Marquee', 'Islamabad Expressway', 'Near PSO pump, Kuri Road, Islamabad Expressway', 'VERIFIED'],
  ['montreal-marquee', 'Montreal Marquee', 'Islamabad Expressway', 'Near Gulberg Greens, Islamabad Expressway', 'VERIFIED'],
  ['royal-marquee', 'Royal Marquee', 'Islamabad Expressway', 'Wildlife Park Chowk, Islamabad Expressway', 'VERIFIED'],
  // Bahria Town (real name)
  ['rubaish-marquee', 'Rubaish Marquee', 'Bahria Town Phase 7', 'Bahria Town Phase 7', 'VERIFIED'],
  // invented names (generic) in Bahria, DHA and other areas
  ['bahria-grand-hall', 'Bahria Grand Hall', 'Bahria Town Phase 7', 'Civic Centre, Bahria Town Phase 7', 'VERIFIED'],
  ['crescent-banquet', 'Crescent Banquet', 'Bahria Enclave', 'Main Boulevard, Bahria Enclave', 'VERIFIED'],
  ['silver-oak-marquee', 'Silver Oak Marquee', 'Bahria Enclave', 'Sector H, Bahria Enclave', 'VERIFIED'],
  ['zarrar-banquet', 'Zarrar Banquet Hall', 'DHA Phase 2', 'GT Road side, DHA Phase 2', 'VERIFIED'],
  ['defence-garden-marquee', 'Defence Garden Marquee', 'DHA Phase 2', 'Sector A, DHA Phase 2', 'VERIFIED'],
  ['golden-palm-marquee', 'Golden Palm Marquee', 'DHA Phase 2', 'Sector J, DHA Phase 2', 'PENDING'],
  ['spice-route-caterers', 'Spice Route Caterers', 'G-13', 'G-13 Markaz', 'VERIFIED'],
  ['nawab-caterers', 'Nawab Caterers', 'I-9', 'I-9 Industrial Area', 'VERIFIED'],
];

// ---------------------------------------------------------------- NGOs (27)
// [slug, name, area, address, status, daily capacity (servings), service radius km,
//  NGO type, beneficiaries (people served per day), shown in the public directory]
// Verified NGOs that opted in appear in GET /api/ngos with a FICTIONAL demo contact
// number and a generic description. Akhuwat has NOT opted in (shows the opt-in rule).
export const NGOS = [
  ['rizq', 'Rizq', 'F-8', 'F-8 Markaz', 'VERIFIED', 400, 15, 'FOOD_KITCHEN', 250, true],
  ['robin-hood-army', 'Robin Hood Army Islamabad', 'F-6', 'F-6 Markaz', 'VERIFIED', 300, 12, 'FOOD_KITCHEN', 200, true],
  ['edhi-foundation', 'Edhi Foundation Islamabad', 'G-9', 'G-9 Markaz', 'VERIFIED', 500, 15, 'SHELTER', 220, true],
  ['saylani', 'Saylani Welfare Trust Islamabad', 'I-8', 'I-8 Markaz', 'VERIFIED', 600, 15, 'FOOD_KITCHEN', 400, true],
  ['sos-village', "SOS Children's Village Islamabad", 'H-8', 'H-8', 'VERIFIED', 150, 10, 'ORPHANAGE', 60, true],
  ['bait-ul-mal', 'Pakistan Bait-ul-Mal Sweet Home', 'G-10', 'G-10', 'VERIFIED', 200, 10, 'ORPHANAGE', 80, true],
  ['akhuwat', 'Akhuwat Islamabad', 'G-8', 'G-8 Markaz', 'VERIFIED', 250, 12, 'OTHER', 150, false],
  ['al-khidmat', 'Al-Khidmat Foundation Islamabad', 'I-10', 'I-10 Markaz', 'PENDING', 300, 12, 'SHELTER', 150, true],
  // more real organisations that run free-meal or welfare work (sector placement is illustrative)
  ['chhipa', 'Chhipa Welfare Association Islamabad', 'I-9', 'I-9 Markaz', 'VERIFIED', 300, 12, 'SHELTER', 120, true],
  ['jdc-welfare', 'JDC Welfare Organization Islamabad', 'G-11', 'G-11 Markaz', 'VERIFIED', 350, 12, 'FOOD_KITCHEN', 200, true],
  ['alamgir-welfare', 'Alamgir Welfare Trust Islamabad', 'G-7', 'G-7 Markaz', 'VERIFIED', 300, 12, 'FOOD_KITCHEN', 180, true],
  ['meso-pakistan', 'MESO Pakistan Islamabad', 'F-10', 'F-10 Markaz', 'VERIFIED', 150, 10, 'FOOD_KITCHEN', 80, true],
  ['thali', 'Thali Islamabad', 'F-11', 'F-11 Markaz', 'VERIFIED', 200, 12, 'FOOD_KITCHEN', 120, true],
  ['bahria-dastarkhwan', 'Bahria Town Dastarkhwan Khanna Pul', 'Islamabad Expressway', 'Khanna Pul, Islamabad Expressway', 'VERIFIED', 500, 15, 'FOOD_KITCHEN', 300, true],
  ['shifa-foundation', 'Shifa Foundation', 'H-8', 'H-8/4', 'VERIFIED', 150, 10, 'OTHER', 100, true],
  ['red-crescent', 'Pakistan Red Crescent Society Islamabad', 'G-6', 'G-6', 'VERIFIED', 250, 12, 'SHELTER', 120, false],
  // invented names (generic), so Bahria, DHA and the Expressway are covered
  ['bahria-community-kitchen', 'Bahria Community Kitchen', 'Bahria Town Phase 7', 'Spring North, Bahria Town Phase 7', 'VERIFIED', 300, 12, 'FOOD_KITCHEN', 150, true],
  ['dha-welfare-dastarkhwan', 'DHA Welfare Dastarkhwan', 'DHA Phase 2', 'Sector E, DHA Phase 2', 'VERIFIED', 250, 12, 'FOOD_KITCHEN', 120, true],
  ['expressway-langar', 'Expressway Langar Trust', 'Islamabad Expressway', 'Koral Chowk, Islamabad Expressway', 'VERIFIED', 300, 15, 'FOOD_KITCHEN', 160, true],
  ['margalla-old-age-home', 'Margalla Old Age Home', 'E-11', 'E-11/2', 'VERIFIED', 90, 8, 'OLD_AGE_HOME', 40, true],
  ['sukoon-elders-home', 'Sukoon Elders Home', 'G-13', 'G-13/1', 'VERIFIED', 80, 8, 'OLD_AGE_HOME', 35, true],
  ['roshni-orphanage', 'Roshni Orphanage', 'I-9', 'I-9/4', 'VERIFIED', 120, 10, 'ORPHANAGE', 50, true],
  ['umeed-childrens-home', "Umeed Children's Home", 'Bahria Enclave', 'Sector C, Bahria Enclave', 'VERIFIED', 100, 10, 'ORPHANAGE', 45, true],
  ['noor-shelter', 'Noor Shelter Home', 'G-11', 'G-11/3', 'VERIFIED', 150, 10, 'SHELTER', 70, true],
  ['barkat-street-kitchen', 'Barkat Street Kitchen', 'I-10', 'I-10 Markaz', 'VERIFIED', 200, 10, 'FOOD_KITCHEN', 100, false],
  ['ujala-womens-shelter', "Ujala Women's Shelter", 'F-11', 'F-11/1', 'PENDING', 80, 8, 'SHELTER', 40, true],
  ['khidmat-kitchen-park-road', 'Khidmat Kitchen Park Road', 'Park Road (Chak Shahzad)', 'Park Road, Chak Shahzad', 'VERIFIED', 200, 12, 'FOOD_KITCHEN', 90, true],
];

// ---------------------------------------------------------------- fictional people
// Account holders for organisations (one manager each), in order of the lists above
export const MANAGER_NAMES = [
  'Ahmed Raza', 'Bilal Khan', 'Usman Tariq', 'Sana Malik', 'Hamza Qureshi', 'Ayesha Siddiqui', 'Faisal Mehmood',
  'Zainab Hussain', 'Omar Farooq', 'Hira Javed', 'Kamran Akhtar', 'Mariam Iqbal', 'Imran Shah', 'Nadia Aslam',
  'Saad Ali', 'Rabia Anwar', 'Tariq Jamil', 'Mehwish Rafiq', 'Adnan Sheikh', 'Fatima Zahra', 'Junaid Butt',
  'Sadia Noor', 'Waqas Ahmed', 'Amna Riaz', 'Shahid Latif', 'Iqra Saleem', 'Naveed Abbasi', 'Asma Kazmi',
  'Haris Chaudhry', 'Mahnoor Khalid', 'Danish Mirza', 'Sobia Rehman', 'Arslan Haider', 'Lubna Pervaiz',
  'Talha Nadeem', 'Kiran Ashraf', 'Fahad Yousaf', 'Rida Zafar', 'Moiz Hassan', 'Saba Qamar Ali', 'Zeeshan Haq',
  'Usama Siddique', 'Hafsa Imtiaz', 'Waleed Anjum',
  'Ali Hamza', 'Sidra Batool', 'Hassan Nawaz', 'Maham Aziz', 'Shoaib Akram', 'Nimra Khalil', 'Bilal Ashfaq',
  'Anum Shahzad', 'Rizwan Ullah', 'Komal Saeed', 'Yasir Mahmood', 'Hina Bashir', 'Asad Rehan', 'Samina Gul',
  'Kashif Iqbal', 'Uzma Tariq', 'Jawad Hussain', 'Aqsa Mumtaz', 'Nabeel Qadir', 'Ramsha Ijaz', 'Shehzad Akhtar',
  'Tayyaba Nisar', 'Fawad Ilyas', 'Madiha Sultan', 'Ehsan Karim', 'Saima Arif', 'Wajahat Shah', 'Bushra Hameed',
  'Atif Nazir', 'Farah Naz', 'Raheel Anwar', 'Zoya Shafiq', 'Qasim Javaid', 'Mehreen Fazal', 'Sarmad Iqbal',
  'Ammara Yasin', 'Khurram Shahid', 'Nida Pervez', 'Umair Saleem', 'Rimsha Asghar', 'Taimoor Aslam', 'Fiza Kanwal',
  'Hammad Rauf', 'Javeria Ahsan', 'Salman Zia', 'Arooj Fatima', 'Daniyal Kiani',
];

// ---------------------------------------------------------------- Food Riders (25)
// Shown to users as "Food Riders" (role VOLUNTEER in the code). All people are FICTIONAL;
// CNICs are fake (they start with 99999, which is not a real district code) and only
// their fingerprint and last 4 digits are stored. Each rider applied to 1 to 3
// organisations that checked the CNIC; the first approval makes the account VERIFIED.
// hours: [from, to] in Pakistan time (null = any time). orgs: [slug, membership status, reason?]
export const RIDERS = [
  // demo logins: volunteer@ (Hassan), volunteer2@ (Areeba), volunteer-pending@ (Saim)
  { name: 'Hassan Raza', availability: 'Any time, mostly evenings', area: null, vehicle: 'CAR', capacity: 200, hours: null, onDuty: true, noShows: 0, orgs: [['rizq', 'APPROVED'], ['savour-foods', 'APPROVED'], ['edhi-foundation', 'APPROVED']] },
  { name: 'Areeba Khan', availability: 'Any time', area: 'F-7', vehicle: 'RICKSHAW', capacity: 120, hours: null, onDuty: true, noShows: 0, orgs: [['robin-hood-army', 'APPROVED'], ['kabul-restaurant', 'APPROVED']] },
  { name: 'Muhammad Owais', availability: 'Weekday afternoons', area: 'Blue Area', vehicle: 'MOTORBIKE', capacity: 40, hours: [12, 18], onDuty: true, noShows: 0, orgs: [['usmania', 'APPROVED'], ['saylani', 'APPROVED']] },
  { name: 'Laiba Farooq', availability: 'Evenings', area: 'F-6', vehicle: 'CAR', capacity: 150, hours: [17, 23], onDuty: true, noShows: 0, orgs: [['robin-hood-army', 'APPROVED'], ['tehzeeb-bakers', 'APPROVED']] },
  { name: 'Abdullah Sheikh', availability: 'Any time', area: null, vehicle: 'MOTORBIKE', capacity: 40, hours: null, onDuty: true, noShows: 1, orgs: [['edhi-foundation', 'APPROVED']] },
  { name: 'Maryam Tahir', availability: 'Weekends', area: 'G-9', vehicle: 'CAR', capacity: 150, hours: [10, 20], onDuty: false, noShows: 0, orgs: [['karachi-naseeb-biryani', 'APPROVED'], ['chhipa', 'APPROVED']] },
  { name: 'Ibrahim Malik', availability: 'Late nights (after 10 pm)', area: 'F-8', vehicle: 'MOTORBIKE', capacity: 40, hours: [22, 6], onDuty: true, noShows: 0, orgs: [['rizq', 'APPROVED'], ['butt-karahi-f8', 'APPROVED'], ['dilli-darwaza', 'PENDING']] },
  { name: 'Noor Fatima', availability: 'Evenings', area: 'I-8', vehicle: 'RICKSHAW', capacity: 120, hours: [17, 23], onDuty: true, noShows: 0, orgs: [['habibi-i8', 'APPROVED'], ['saylani', 'APPROVED'], ['chhipa', 'APPROVED']] },
  { name: 'Zain Ul Abideen', availability: 'Weekday mornings', area: 'G-10', vehicle: 'BICYCLE', capacity: 20, hours: [7, 13], onDuty: false, noShows: 2, orgs: [['akhuwat', 'APPROVED']] },
  { name: 'Eman Rizwan', availability: 'Weekends', area: 'F-10', vehicle: 'CAR', capacity: 150, hours: null, onDuty: true, noShows: 0, orgs: [['student-biryani', 'APPROVED'], ['sos-village', 'APPROVED']] },
  { name: 'Saim Javed', availability: 'Evenings', area: null, vehicle: 'MOTORBIKE', capacity: 40, hours: null, onDuty: false, noShows: 0, orgs: [['savour-foods', 'PENDING'], ['edhi-foundation', 'PENDING']] },
  { name: 'Alishba Noor', availability: 'Any time', area: 'G-11', vehicle: 'BICYCLE', capacity: 20, hours: null, onDuty: false, noShows: 0, orgs: [['rizq', 'REJECTED', 'We need riders with a motorbike or car for our evening runs'], ['akhuwat', 'PENDING']] },
  { name: 'Ayan Qureshi', availability: 'Evenings', area: 'E-11', vehicle: 'CAR', capacity: 150, hours: [16, 0], onDuty: true, noShows: 0, orgs: [['margalla-grande', 'APPROVED'], ['monal-marquee', 'APPROVED'], ['saylani', 'APPROVED']] },
  { name: 'Mahrukh Ali', availability: 'Weekends', area: 'Bahria Town Phase 7', vehicle: 'RICKSHAW', capacity: 120, hours: null, onDuty: true, noShows: 0, orgs: [['bbq-tonight-bahria', 'APPROVED'], ['bahria-community-kitchen', 'APPROVED']] },
  { name: 'Shayan Akhtar', availability: 'Any time', area: 'DHA Phase 2', vehicle: 'CAR', capacity: 150, hours: null, onDuty: true, noShows: 0, orgs: [['zarrar-banquet', 'APPROVED'], ['capital-banquet', 'APPROVED'], ['dha-welfare-dastarkhwan', 'APPROVED']] },
  { name: 'Hamza Iqbal', availability: 'Afternoons', area: 'Saddar, Rawalpindi', vehicle: 'MOTORBIKE', capacity: 40, hours: [11, 19], onDuty: true, noShows: 0, orgs: [['savour-foods-pindi', 'APPROVED'], ['butt-karahi-saddar', 'APPROVED']] },
  { name: 'Ayesha Siddiqui', availability: 'Evenings', area: 'Satellite Town, Rawalpindi', vehicle: 'RICKSHAW', capacity: 120, hours: [16, 23], onDuty: true, noShows: 0, orgs: [['jazeera-foods', 'APPROVED'], ['refreshment-center', 'APPROVED']] },
  { name: 'Usman Ghani', availability: 'Early mornings (nashta time)', area: 'Kartarpura, Rawalpindi', vehicle: 'MOTORBIKE', capacity: 40, hours: [5, 11], onDuty: true, noShows: 0, orgs: [['kala-khan-nihari', 'APPROVED'], ['sufi-jee-nashta', 'APPROVED']] },
  { name: 'Hira Aslam', availability: 'Evenings', area: 'Stadium Road, Rawalpindi', vehicle: 'CAR', capacity: 150, hours: [17, 0], onDuty: true, noShows: 0, orgs: [['habibi-pindi', 'APPROVED'], ['butt-karahi-stadium', 'APPROVED']] },
  { name: 'Bilal Ahmed', availability: 'Any time', area: 'PWD, Rawalpindi', vehicle: 'MOTORBIKE', capacity: 40, hours: null, onDuty: true, noShows: 0, orgs: [['tandoori-pwd', 'APPROVED'], ['dha-welfare-dastarkhwan', 'APPROVED']] },
  { name: 'Sana Javaid', availability: 'Weekends and evenings', area: 'Bahria Town Phase 4', vehicle: 'CAR', capacity: 150, hours: null, onDuty: true, noShows: 0, orgs: [['amir-shinwari', 'APPROVED'], ['khiva-revolving', 'APPROVED'], ['rubaish-marquee', 'APPROVED']] },
  { name: 'Talha Mehmood', availability: 'Wedding nights', area: 'Islamabad Expressway', vehicle: 'RICKSHAW', capacity: 120, hours: [18, 2], onDuty: false, noShows: 0, orgs: [['fortress-marquee', 'APPROVED'], ['empire-marquee', 'APPROVED']] },
  { name: 'Zoya Imran', availability: 'Afternoons', area: 'G-6', vehicle: 'BICYCLE', capacity: 20, hours: [12, 18], onDuty: true, noShows: 0, orgs: [['jahangir-melody', 'APPROVED'], ['thali', 'APPROVED']] },
  // Suspended by one organisation (still works for another): shows that a suspension is per organisation
  { name: 'Danish Raza', availability: 'Evenings', area: 'F-11', vehicle: 'MOTORBIKE', capacity: 40, hours: null, onDuty: true, noShows: 1, orgs: [['cheema-chattha', 'SUSPENDED', 'Arrived 40 minutes late twice this week'], ['sos-village', 'APPROVED']] },
  // Blocked by an admin everywhere (account REJECTED), although an organisation had approved her
  { name: 'Kiran Shah', availability: 'Any time', area: 'G-13', vehicle: 'CAR', capacity: 150, hours: null, onDuty: false, noShows: 3, blocked: true, orgs: [['saylani', 'APPROVED']] },
];

// Menu items by restaurant style: [name, category name, typical daily sales]
export const MENUS = {
  desi: [['Chicken Biryani', 'Rice and biryani', 120], ['Chicken Karahi', 'Cooked meals', 80], ['Naan', 'Bread and bakery', 300], ['Daal Mash', 'Lentils and vegetable dishes', 70], ['Mutton Qorma', 'Cooked meals', 60]],
  afghan: [['Kabuli Pulao', 'Rice and biryani', 110], ['Chapli Kabab', 'Barbecue and kababs', 90], ['Afghani Naan', 'Bread and bakery', 250], ['Mutton Tikka', 'Barbecue and kababs', 60]],
  bakery: [['Chicken Patties', 'Bread and bakery', 200], ['Sandwich Bread', 'Bread and bakery', 150], ['Chocolate Pastry', 'Sweets and desserts', 120], ['Milk Cake', 'Dairy', 60]],
  fastfood: [['Zinger Burger', 'Fast food', 180], ['Fries', 'Fast food', 220], ['Chicken Wrap', 'Fast food', 90], ['Hot Wings', 'Fast food', 120], ['Soft Drinks', 'Drinks and juices', 250]],
  bbq: [['Chicken Tikka', 'Barbecue and kababs', 90], ['Seekh Kabab', 'Barbecue and kababs', 110], ['Chicken Karahi', 'Cooked meals', 70], ['Naan', 'Bread and bakery', 280]],
  biryani: [['Chicken Biryani', 'Rice and biryani', 160], ['Beef Pulao', 'Rice and biryani', 90], ['Shami Kabab', 'Barbecue and kababs', 80], ['Raita', 'Salads and raita', 120]],
  nashta: [['Halwa Puri', 'Breakfast items', 150], ['Beef Nihari', 'Nihari and haleem', 90], ['Chicken Haleem', 'Nihari and haleem', 70], ['Chana', 'Lentils and vegetable dishes', 110], ['Khamiri Roti', 'Bread and bakery', 250]],
  // marquees / caterers: a typical Pakistani wedding / banquet menu (planned per event)
  marquee: [
    ['Chicken Biryani', 'Rice and biryani', 0], ['Mutton Qorma', 'Cooked meals', 0], ['Chicken Tikka and Seekh Kabab', 'Barbecue and kababs', 0],
    ['Naan and Roghni Naan', 'Bread and bakery', 0], ['Mixed Sabzi', 'Lentils and vegetable dishes', 0], ['Salad and Raita', 'Salads and raita', 0],
    ['Zarda and Kheer', 'Sweets and desserts', 0], ['Fresh Fruit', 'Fruit and vegetables', 0], ['Soft Drinks and Mineral Water', 'Drinks and juices', 0],
  ],
};

// Short demo logins (documented in docs/api/README.md) -> which record they belong to
export const DEMO_LOGINS = {
  restaurant: 'savour-foods',
  events: 'serena-hotel',
  caterer: 'park-road-banquet',
  ngo: 'rizq',
  ngo2: 'robin-hood-army',
  'ngo-pending': 'al-khidmat',
  volunteer: 'Hassan Raza',
  volunteer2: 'Areeba Khan',
  'volunteer-pending': 'Saim Javed',
};
