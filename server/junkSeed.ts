export interface RawJunkSeed {
  slug: string;
  name: string;
  category: string;
  servingDescription: string;
  servingGrams: number;
  kcal: number; // total per serving
  protein: number;
  carbs: number;
  fat: number;
  sugar: number;
  sodium: number;
  fibre: number;
  alternatives: string[];
  portionTip: string;
}

const J = (
  slug: string,
  name: string,
  category: string,
  servingDescription: string,
  servingGrams: number,
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  sugar: number,
  sodium: number,
  fibre: number,
  alternatives: string[],
  portionTip: string
): RawJunkSeed => ({
  slug,
  name,
  category,
  servingDescription,
  servingGrams,
  kcal,
  protein,
  carbs,
  fat,
  sugar,
  sodium,
  fibre,
  alternatives,
  portionTip,
});

// 62 curated predefined junk foods (including Indian fast food)
export const JUNK_SEED: RawJunkSeed[] = [
  // Indian Fast Food
  J('samosa-potato', 'Aloo Samosa', 'Indian Fast Food', '2 medium samosas', 150, 390, 6.2, 46, 20, 3.2, 540, 3.4, ['roasted-chana', 'dhokla-khaman', 'moong-chilla'], 'Share a single samosa and pair with green mint chutney instead of sweet tamarind chutney.'),
  J('vada-pav', 'Vada Pav', 'Indian Fast Food', '1 vada pav', 140, 310, 6.8, 42, 13, 3.5, 620, 3.2, ['poha-no-nuts', 'sprouts-bhel', 'idli-steamed'], 'Ask for less fried garlic chutney oil and add cucumber slices on the side.'),
  J('pani-puri', 'Pani Puri (Golgappa)', 'Indian Fast Food', '6 puris', 120, 220, 3.8, 36, 6.8, 5.2, 590, 2.4, ['kala-chana-chaat', 'sprouts-salad-moong', 'guava-chaat'], 'Request mint-cumin water with less black salt and skip sweet date syrup.'),
  J('pav-bhaji', 'Butter Pav Bhaji', 'Indian Fast Food', '2 pav + bhaji', 280, 560, 12.4, 68, 26, 8.6, 980, 6.2, ['daliya-veg', 'besan-chilla', 'roti-wheat'], 'Ask for light butter on the pav and swap one pav for extra vegetable bhaji.'),
  J('kachori-dal', 'Dal Kachori', 'Indian Fast Food', '2 kachoris', 140, 440, 8.6, 48, 24, 2.8, 610, 3.6, ['khichdi-moong', 'dhokla-khaman', 'makhana-roasted'], 'Limit to 1 piece and balance later with a high-fibre salad or clear soup.'),
  J('jalebi', 'Jalebi', 'Indian Fast Food', '3 medium pieces', 100, 340, 2.8, 64, 8.2, 46, 35, 0.5, ['dates-khajoor', 'apple-fresh', 'figs-anjeer'], 'Treat 1 piece as a tasting portion after a protein-rich meal to slow sugar spikes.'),
  J('gulab-jamun', 'Gulab Jamun', 'Indian Fast Food', '2 pieces with syrup', 120, 360, 4.4, 54, 14, 38, 60, 0.6, ['pomegranate', 'greek-yogurt-berries', 'dates-khajoor'], 'Squeeze out excess sugar syrup and enjoy a single warm piece.'),
  J('chole-bhature', 'Chole Bhature', 'Indian Fast Food', '2 bhature + chole', 320, 680, 16.4, 78, 34, 6.2, 1080, 7.2, ['chana-masala', 'roti-wheat', 'kala-chana-chaat'], 'Eat 1 bhatura with double chole and onion-lemon salad for better satiety.'),
  J('medu-vada-fried', 'Fried Medu Vada', 'Indian Fast Food', '2 vadas', 130, 350, 8.2, 34, 20, 1.4, 490, 3.2, ['idli-steamed', 'pesarattu', 'sambar-veg'], 'Pair 1 vada with steamed idli and vegetable sambar instead of two fried vadas.'),
  J('sev-puri', 'Sev Puri', 'Indian Fast Food', '6 pieces', 130, 320, 5.4, 40, 15, 7.4, 640, 3.0, ['sprouts-bhel', 'corn-salad', 'carrot-kosambari'], 'Ask for light sev and double onion-tomato-sprouts topping.'),
  J('dahi-puri', 'Dahi Puri', 'Indian Fast Food', '6 pieces', 160, 290, 6.2, 38, 12, 11.2, 560, 2.6, ['curd-berries-flax', 'raita-cucumber', 'sprouts-bhel'], 'Use plain curd and reduce sweet chutney drizzle by half.'),
  J('bhel-puri-street', 'Street Bhel Puri', 'Indian Fast Food', '1 plate', 150, 280, 5.8, 44, 9.2, 7.8, 620, 3.2, ['paneer-bhel-light', 'makhana-roasted', 'sprouts-bhel'], 'Swap half the fried sev for roasted chana and fresh pomegranate.'),
  J('pakora-onion', 'Onion Pakora (Bhajiya)', 'Indian Fast Food', '1 plate (6 pcs)', 120, 360, 6.0, 32, 23, 2.8, 520, 3.1, ['besan-chilla', 'muthiya-steamed', 'roasted-chana'], 'Limit to 2–3 pieces and blot excess surface oil with a tissue.'),
  J('bread-pakora', 'Stuffed Bread Pakora', 'Indian Fast Food', '1 large piece', 140, 390, 7.8, 42, 21, 3.4, 590, 2.4, ['moong-chilla', 'dhokla-khaman', 'panner-wrap-wheat'], 'Choose grilled whole-wheat sandwiches over deep-fried battered bread.'),
  J('mysore-pak', 'Mysore Pak', 'Indian Fast Food', '2 pieces', 80, 410, 4.6, 38, 27, 30, 25, 1.2, ['sesame-ladoo', 'figs-anjeer', 'dates-khajoor'], 'Keep it to half a piece alongside unsweetened tea or coffee.'),
  J('ragda-pattice', 'Ragda Pattice', 'Indian Fast Food', '1 plate', 220, 390, 9.2, 52, 16, 6.4, 710, 5.8, ['chana-masala', 'kala-chana-chaat', 'sprouts-salad-moong'], 'Extra ragda peas and less fried potato tikki improves protein and fibre.'),
  J('masala-puri', 'Bangalore Masala Puri', 'Indian Fast Food', '1 plate', 200, 340, 7.2, 46, 14, 4.8, 660, 4.6, ['kala-chana-chaat', 'poha-sprouts', 'sambar-veg'], 'Skip extra crushed puri on top and add grated carrot & coriander.'),
  J('aloo-tikki-chaat', 'Aloo Tikki Chaat', 'Indian Fast Food', '2 tikkis', 180, 410, 6.8, 50, 20, 8.2, 680, 3.8, ['sweet-potato-boiled', 'sprouts-bhel', 'moong-chilla'], 'Shallow-pan toasted tikki with plain curd cuts oil significantly.'),
  J('momos-fried', 'Fried Veg Momos', 'Indian Fast Food', '6 pieces', 180, 370, 8.2, 44, 18, 2.4, 720, 2.8, ['dhokla-khaman', 'idli-steamed', 'muthiya-steamed'], 'Choose steamed momos over fried ones to save around 130 kcal.'),
  J('manchurian-dry', 'Gobi / Veg Manchurian', 'Indian Fast Food', '1 plate', 200, 390, 6.2, 46, 20, 9.4, 960, 3.4, ['broccoli-stir-fry', 'mushroom-masala', 'cabbage-stir-fry'], 'Watch the sodium content and drink extra water afterwards.'),

  // Burgers
  J('burger-veg-cheese', 'Crispy Veg Cheese Burger', 'Burgers', '1 burger', 180, 440, 12.2, 48, 22, 7.4, 820, 3.2, ['panner-wrap-wheat', 'besan-chilla', 'chickpea-salad'], 'Skip mayo and extra cheese slice to save ~140 kcal.'),
  J('burger-aloo-tikki', 'Aloo Tikki Burger', 'Burgers', '1 burger', 160, 360, 7.6, 46, 16, 6.2, 710, 2.8, ['panner-wrap-wheat', 'moong-chilla', 'roti-wheat'], 'Ask for lettuce, tomato, and mustard instead of creamy sauce.'),
  J('burger-chicken-classic', 'Classic Chicken Burger', 'Burgers', '1 burger', 190, 460, 22.0, 40, 23, 6.0, 860, 2.2, ['chicken-wrap-wheat', 'chicken-grilled-tikka', 'chicken-stir-fry'], 'Grilled chicken without mayonnaise cuts calories nearly in half.'),
  J('burger-double-cheese', 'Double Cheeseburger', 'Burgers', '1 large burger', 240, 650, 31.0, 42, 39, 8.8, 1240, 2.4, ['chicken-wrap-wheat', 'egg-bhurji', 'chicken-grilled-tikka'], 'Split it or pick a single grilled patty with a side salad.'),
  J('burger-paneer-fried', 'Fried Paneer Burger', 'Burgers', '1 burger', 200, 520, 17.6, 44, 30, 6.8, 910, 2.8, ['paneer-tikka', 'panner-wrap-wheat', 'palak-paneer'], 'Swap fried paneer fillet for grilled paneer tikka wrap.'),

  // Pizza
  J('pizza-margherita', 'Margherita Cheese Pizza', 'Pizza', '2 medium slices', 200, 520, 20.4, 62, 21, 5.8, 980, 3.2, ['paratha-paneer', 'panner-wrap-wheat', 'uttapam-veg'], 'Stop at 1 slice and pair with a large bowl of kachumber salad.'),
  J('pizza-pepperoni', 'Pepperoni Pizza', 'Pizza', '2 medium slices', 210, 610, 25.0, 58, 30, 5.4, 1260, 2.8, ['chicken-wrap-wheat', 'chicken-grilled-tikka', 'egg-omelette-spinach'], 'Thin crust lowers refined carb intake by about 25%.'),
  J('pizza-veggie-supreme', 'Veggie Cheese Burst Pizza', 'Pizza', '2 medium slices', 240, 680, 22.0, 70, 34, 7.6, 1340, 4.4, ['uttapam-veg', 'panner-wrap-wheat', 'roasted-veggie-quinoa'], 'Skip cheese-burst crust to avoid ~180 kcal of extra saturated fat.'),
  J('pizza-paneer-tikka', 'Paneer Tikka Pizza', 'Pizza', '2 medium slices', 220, 590, 24.0, 60, 27, 6.4, 1120, 3.6, ['paneer-tikka', 'spinach-paneer-roll', 'roti-wheat'], 'Choose thin crust and skip dipping sauces.'),
  J('garlic-bread-cheese', 'Cheesy Garlic Bread', 'Pizza', '3 pieces', 120, 390, 10.8, 42, 20, 3.8, 690, 2.0, ['bread-whole-wheat', 'avocado-toast', 'roasted-chana'], 'One piece as a starter is usually plenty alongside a salad.'),

  // Fries & Sides
  J('fries-medium', 'French Fries (Medium)', 'Fries', '1 medium pack', 115, 365, 4.2, 48, 17, 0.5, 420, 4.0, ['sweet-potato-boiled', 'makhana-roasted', 'roasted-chana'], 'Share one small portion rather than ordering a personal medium pack.'),
  J('fries-peri-peri', 'Peri-Peri Loaded Fries', 'Fries', '1 large tray', 180, 540, 7.6, 62, 29, 2.4, 980, 4.8, ['sweet-potato-boiled', 'kala-chana-chaat', 'corn-salad'], 'Ask for sauce on the side and limit cheese drizzle.'),
  J('onion-rings', 'Deep-Fried Onion Rings', 'Fries', '8 rings', 120, 410, 4.8, 44, 24, 5.4, 620, 2.6, ['makhana-roasted', 'kachumber-salad', 'cucumber-dahi-salad'], 'Roasted vegetables offer the crunch with a fraction of the oil.'),
  J('cheese-nacho-chips', 'Loaded Cheese Nachos', 'Fries', '1 bowl', 150, 510, 10.4, 52, 29, 4.2, 920, 3.8, ['roasted-chana', 'sprouts-bhel', 'corn-salad'], 'Swap half the chips for tomato salsa and boiled black beans.'),

  // Fried Chicken
  J('fried-chicken-strips', 'Crispy Fried Chicken Strips', 'Fried Chicken', '4 pieces', 160, 460, 26.0, 24, 29, 1.2, 880, 1.4, ['chicken-grilled-tikka', 'chicken-stir-fry', 'egg-boiled'], 'Remove breading or switch to grilled tandoori chicken.'),
  J('fried-chicken-wings', 'Fried Chicken Wings', 'Fried Chicken', '6 wings', 180, 540, 30.0, 14, 40, 2.6, 980, 0.6, ['chicken-grilled-tikka', 'fish-tikka-grilled', 'chicken-soup-clear'], 'Eat 3 wings with crunchy celery/cucumber sticks.'),
  J('chicken-nuggets', 'Chicken Nuggets', 'Fried Chicken', '6 pieces', 110, 290, 14.2, 18, 18, 0.8, 560, 1.0, ['chicken-stir-fry', 'egg-boiled', 'paneer-tikka'], 'Skip sugary dipping sauces to save 60–90 extra kcal.'),
  J('chicken-popcorn', 'Crispy Chicken Popcorn', 'Fried Chicken', '1 medium tub', 130, 390, 18.0, 26, 24, 1.4, 790, 1.2, ['chicken-grilled-tikka', 'roasted-chana', 'egg-bhurji'], 'Divide into two servings before eating from the tub.'),

  // Sandwiches
  J('sandwich-grilled-cheese', 'Grilled Cheese Sandwich', 'Sandwiches', '1 full sandwich', 160, 440, 13.8, 42, 24, 4.6, 860, 2.4, ['avocado-toast', 'panner-wrap-wheat', 'egg-omelette-spinach'], 'Use whole wheat bread and pair with tomato soup instead of chips.'),
  J('sandwich-club-mayo', 'Creamy Mayo Club Sandwich', 'Sandwiches', '1 triple decker', 240, 580, 22.0, 48, 33, 6.2, 1080, 3.2, ['chicken-wrap-wheat', 'spinach-paneer-roll', 'chickpea-salad'], 'Skip the middle slice of bread and swap mayo for hung curd spread.'),
  J('sandwich-bombay-butter', 'Butter Masala Toast Sandwich', 'Sandwiches', '1 sandwich', 180, 380, 8.2, 46, 18, 4.8, 690, 3.6, ['moong-chilla', 'panner-wrap-wheat', 'bread-whole-wheat'], 'Ask for unbuttered grilling and extra mint chutney.'),
  J('hot-dog-veg', 'Classic Hot Dog', 'Sandwiches', '1 hot dog', 140, 340, 10.6, 36, 17, 5.4, 840, 1.8, ['panner-wrap-wheat', 'chicken-wrap-wheat', 'besan-chilla'], 'Processed fillings run high in sodium; hydrate well afterwards.'),

  // Cakes & Pastries
  J('cake-chocolate-slice', 'Chocolate Truffle Cake', 'Cakes & Pastries', '1 slice', 100, 380, 4.8, 46, 20, 32, 190, 2.4, ['dates-khajoor', 'greek-yogurt-berries', 'apple-fresh'], 'Share one slice between two people for dessert.'),
  J('cake-red-velvet', 'Red Velvet Cream Slice', 'Cakes & Pastries', '1 slice', 110, 410, 4.2, 48, 22, 34, 240, 1.2, ['berries-mixed', 'figs-anjeer', 'pomegranate'], 'Scraping off half the cream frosting cuts 120+ kcal.'),
  J('pastry-pineapple', 'Pineapple Cream Pastry', 'Cakes & Pastries', '1 pastry', 95, 310, 3.4, 38, 16, 26, 140, 0.8, ['papaya-ripe', 'orange-fresh', 'curd-berries-flax'], 'Fresh fruit with plain curd satisfies sweet cravings with fibre.'),
  J('donut-glazed', 'Chocolate Glazed Donut', 'Cakes & Pastries', '1 donut', 75, 310, 3.8, 36, 17, 19, 250, 1.4, ['banana-ripe', 'oatmeal-dates-almonds', 'apple-fresh'], 'Enjoy half a donut with black coffee or unsweetened tea.'),
  J('croissant-butter', 'Butter Croissant', 'Cakes & Pastries', '1 croissant', 70, 285, 5.6, 32, 15, 7.2, 260, 1.6, ['bread-whole-wheat', 'avocado-toast', 'idli-steamed'], 'Pair with eggs or plain yogurt so it does not spike blood glucose alone.'),
  J('brownie-fudge', 'Chocolate Fudge Brownie', 'Cakes & Pastries', '1 square', 85, 360, 4.4, 42, 20, 28, 165, 2.0, ['dates-khajoor', 'walnuts', 'figs-anjeer'], 'Cut into bite-sized halves and savour slowly.'),
  J('puff-veg-bakery', 'Bakery Veg Puff', 'Cakes & Pastries', '1 puff', 90, 290, 4.8, 30, 17, 2.6, 480, 2.2, ['dhokla-khaman', 'muthiya-steamed', 'handvo-baked'], 'Puff pastry uses high-saturated-fat shortening; pick steamed snacks instead.'),
  J('cookie-choco-chip', 'Chocolate Chip Cookies', 'Cakes & Pastries', '3 cookies', 75, 355, 3.8, 48, 17, 25, 240, 1.8, ['almonds-soaked', 'makhana-roasted', 'apple-fresh'], 'Take 1 cookie out of the pack and put the packet away.'),

  // Ice Cream
  J('icecream-chocolate', 'Chocolate Ice Cream', 'Ice Cream', '2 scoops', 130, 290, 4.8, 32, 16, 26, 85, 1.2, ['greek-yogurt-berries', 'curd-berries-flax', 'banana-ripe'], 'Use a small cup with 1 scoop and top with fresh berries.'),
  J('icecream-vanilla', 'Vanilla Ice Cream', 'Ice Cream', '2 scoops', 130, 265, 4.4, 30, 14, 24, 90, 0, ['greek-yogurt-berries', 'cottage-cheese-fruit', 'papaya-ripe'], 'Frozen mashed banana blended with curd is a lighter option.'),
  J('kulfi-malai', 'Malai Kulfi', 'Ice Cream', '1 stick', 90, 235, 4.6, 26, 12.6, 21, 70, 0.2, ['curd-berries-flax', 'figs-anjeer', 'milk-toned'], 'Stick portions are easier to manage than large tubs.'),
  J('milkshake-chocolate', 'Thick Chocolate Milkshake', 'Ice Cream', '1 tall glass', 350, 490, 9.6, 68, 20, 56, 190, 1.8, ['protein-smoothie-banana', 'haldi-doodh', 'lassi-plain'], 'Liquid sugar hits blood glucose fast; swap for spiced buttermilk or milk smoothie.'),

  // Chips & Packaged Snacks
  J('chips-potato-salted', 'Salted Potato Chips', 'Chips', '1 standard pack', 50, 268, 3.4, 26, 17, 0.6, 310, 2.0, ['makhana-roasted', 'roasted-chana', 'chana-jor-garam'], 'Pour a single handful into a bowl instead of eating from the bag.'),
  J('chips-masala-corn', 'Masala Corn Tortilla Chips', 'Chips', '1 pack', 60, 305, 3.8, 36, 16, 2.8, 420, 3.2, ['steamed-corn-cob', 'corn-salad', 'makhana-roasted'], 'Check serving size labels — large bags contain 3–4 servings.'),
  J('namkeen-bhujia', 'Aloo Bhujia / Mixture', 'Chips', '1 small katori', 50, 290, 5.2, 22, 20, 1.8, 440, 2.6, ['roasted-chana', 'makhana-roasted', 'sprouts-bhel'], 'Mix 1 tbsp bhujia into 1 bowl of sprouts salad for the crunch.'),
  J('instant-noodles', 'Instant Masala Noodles', 'Chips', '1 cooked pack', 220, 340, 7.6, 48, 13, 2.2, 1180, 2.4, ['oats-masala', 'daliya-veg', 'khichdi-moong'], 'Use only half the seasoning packet and add spinach, peas, or an egg.'),

  // Soft Drinks & Sweetened Beverages
  J('cola-regular', 'Regular Cola Soft Drink', 'Soft Drinks', '1 can (330 ml)', 330, 139, 0, 35, 0, 35, 15, 0, ['lemon-mint-water', 'buttermilk-chaas', 'coconut-water'], 'Swap sugary soda for chilled lemon mint water or tender coconut water.'),
  J('energy-drink', 'Sweetened Energy Drink', 'Soft Drinks', '1 can (250 ml)', 250, 115, 0, 28, 0, 27, 190, 0, ['green-tea', 'coconut-water', 'lemon-mint-water'], 'Prefer plain water + adequate sleep instead of sugary caffeine drinks.'),
  J('packed-mango-drink', 'Packaged Mango Drink', 'Soft Drinks', '1 tetrapack (250 ml)', 250, 150, 0.2, 37, 0, 34, 30, 0.2, ['mango-ripe', 'orange-fresh', 'buttermilk-chaas'], 'Eating whole ripe mango gives fibre and far slower sugar absorption.'),
  J('iced-tea-bottled', 'Bottled Lemon Iced Tea', 'Soft Drinks', '1 bottle (300 ml)', 300, 108, 0, 26, 0, 25, 42, 0, ['green-tea', 'lemon-mint-water', 'ash-gourd-juice'], 'Brew fresh tea at home with lemon and zero added sugar.'),
];
