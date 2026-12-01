/** Local PGlite demo only. Never connects to DATABASE_URL. Stop the server first. */
import { PGlite } from '@electric-sql/pglite';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { sanitizeRichText } from '../src/services/menuValidation.js';

// Prices are fictional EUR per item, not booking charges.
const menus = [
 ['breakfast','Continental','Bread, butter, jam, yogurt, coffee or tea',[
 ['HOT DRINKS',['Espresso','1.50'],['Cappuccino','2.50'],['Barley coffee','2.00'],['Hot chocolate','3.50'],['Mountain herbal tea','2.80']],
 ['BAKERY',['Butter croissant','2.20'],['Fresh bread with butter and jam','4.00'],['Apple cake','4.00']],
 ['FRESH & LIGHT',['Alpine yogurt with berries','5.50'],['Seasonal fruit bowl','4.50'],['Fresh orange juice','4.00']]]],
 ['breakfast','Hiker’s breakfast',null,[['HOT DRINKS',['Espresso','1.50'],['Barley coffee','2.00'],['Cappuccino','2.50'],['Tea with honey','3.00']],['SAVOURY BREAKFAST',['Scrambled eggs with speck','8.50','Served with toasted rye bread'],['Mountain cheese toast','6.50']],['SWEET BREAKFAST',['Pancakes with blueberry jam','7.00'],['Oat porridge with apples','5.50'],['Fresh orange juice','4.00']]]],
 ['breakfast','Sweet alpine breakfast',null,[['COFFEE & TEA',['Espresso','1.50'],['Barley coffee','2.00'],['Latte macchiato','3.00'],['Hot chocolate','3.50']],['FROM THE BAKERY',['Apricot croissant','2.50'],['Hazelnut cake','4.50'],['Apple strudel','5.50']],['FRESH SELECTION',['Yogurt with granola','5.50'],['Fruit salad','4.50']]]],
 ['lunch','Mountain lunch','Polenta with cheese and a dessert',[
 ['STARTERS',['Cured meat selection','12.00','Speck, salami and rye bread'],['Alpine cheese board','11.00','Local cheeses and mountain honey']],['FIRST COURSES',['Polenta concia with venison stew','18.00','Melted alpine cheese and slow-cooked venison'],['Porcini risotto','15.00','Carnaroli rice and parsley']],['MAIN COURSES',['Braised beef cheek','20.00','Red wine jus'],['Grilled sausage trio','16.00','Rustic mustard']],['SIDE DISHES',['Seasonal vegetables','5.50'],['French fries','5.00']],['DESSERTS',['Apple strudel','6.00','Served warm with vanilla cream'],['Cake of the day','5.50']]]],
 ['lunch','Vegetarian lunch','Vegetable soup and a dessert',[
 ['STARTERS',['Mountain cheese selection','11.00','Walnuts and honey'],['Tomato bruschetta','7.50']],['FIRST COURSES',['Barley and vegetable soup','10.00'],['Porcini risotto','15.00']],['MAIN COURSES',['Polenta with grilled vegetables','14.00','Alpine cheese and seasonal vegetables'],['Spinach and ricotta dumplings','13.50']],['SIDE DISHES',['Roasted potatoes','5.00'],['Mixed salad','5.50']],['DESSERTS',['Apple strudel','6.00'],['Berry panna cotta','5.50']]]],
 ['lunch','Trail lunch',null,[['STARTERS',['Speck and cheese board','11.00'],['Rustic bruschetta','7.50']],['WARM DISHES',['Goulash soup','12.00','Beef, paprika and potatoes'],['Polenta with mushrooms','13.50'],['Tagliatelle with mountain ragù','14.50']],['DESSERTS',['Chocolate cake','5.50'],['Apple strudel','6.00']],['DRINKS',['Mountain herbal tea','2.80'],['Apple juice','3.50']]]],
 ['aperitivo','Aperitivo','Local cured meats, cheese and a drink',[
 ['SHARING PLATES',['Alpine charcuterie board','15.00','Speck, salami, pickles and rye bread'],['Local cheese board','13.00','Honey and walnuts'],['Rustic bruschetta trio','9.00']],['APERITIFS',['Alpine spritz','7.00'],['Hugo','7.00'],['Glass of house wine','5.00']],['ALCOHOL-FREE',['Elderflower lemonade','4.50'],['Sparkling apple juice','4.00'],['Berry mocktail','6.00']]]],
 ['aperitivo','Sunset aperitif',null,[['SMALL BITES',['Crispy polenta bites','7.00'],['Mountain cheese crostini','8.00'],['Mixed olives and breadsticks','5.00']],['DRINKS',['Hugo','7.00'],['Local craft beer','6.00'],['Rosemary lemonade','4.50'],['Alcohol-free spritz','6.00']]]],
 ['dinner','Hut dinner','Pasta, main course and dessert',[
 ['STARTERS',['Alpine cured meats','12.00'],['Warm mushroom crostini','9.00']],['FIRST COURSES',['Tagliatelle with venison ragù','16.00'],['Pumpkin and sage risotto','14.50']],['MAIN COURSES',['Braised beef cheek','21.00','Red wine reduction and rosemary'],['Venison stew','22.00','Served with creamy polenta']],['SIDE DISHES',['Roasted potatoes','5.00'],['Seasonal vegetables','5.50']],['DESSERTS',['Apple strudel','6.00'],['Dark chocolate mousse','6.50']]]],
 ['dinner','Vegetarian dinner','Pasta, vegetable main course and dessert',[
 ['STARTERS',['Baked tomino cheese','10.00','Mountain honey and toasted bread'],['Beetroot carpaccio','9.00']],['FIRST COURSES',['Spinach and ricotta ravioli','15.00','Butter and sage'],['Porcini risotto','15.00']],['MAIN COURSES',['Mushroom and polenta bake','16.00'],['Grilled seasonal vegetable platter','14.00']],['SIDE DISHES',['Rosemary potatoes','5.00'],['Mixed salad','5.50']],['DESSERTS',['Berry panna cotta','5.50'],['Apple strudel','6.00']]]],
 ['dinner','Winter lodge dinner',null,[['STARTERS',['Warm goat cheese toast','10.00'],['Cured meat selection','12.00']],['FIRST COURSES',['Alpine cheese gnocchi','14.50'],['Porcini tagliatelle','16.00']],['MAIN COURSES',['Roast pork with herbs','19.00'],['Slow-cooked venison','22.00']],['SIDE DISHES',['Roasted root vegetables','5.50'],['Creamy polenta','5.00']],['DESSERTS',['Hazelnut semifreddo','6.50'],['Warm apple cake','6.00']]]],
];
const escape = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const render = sections => sanitizeRichText(sections.map(([heading,...items]) => `<p><strong>${escape(heading)}</strong></p><ul>${items.map(([name,price,description]) => `<li>${escape(name)} — €${price}${description ? `<ul><li><em>${escape(description)}</em></li></ul>` : ''}</li>`).join('')}</ul>`).join(''));
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
if (args.some(a => a !== '--dry-run')) throw new Error('Only --dry-run is supported.');
const dir = resolve(process.env.PGLITE_DIR || 'database/pglite');
if (process.env.DATABASE_URL || process.env.NODE_ENV === 'production') throw new Error('Local PGlite only. Remove DATABASE_URL / production configuration.');
if (!existsSync(dir)) throw new Error(`Local database not found: ${dir}. Start the local backend once, then stop it.`);
const db = new PGlite(dir);
try {
 await db.waitReady;
 await db.exec('BEGIN');
 let added=0, updated=0, preserved=0;
 for (const [meal,name,old,sections] of menus) {
   const content=render(sections);
   const mealRow=(await db.query('SELECT id FROM meals WHERE meal_type=$1',[meal])).rows[0];
   if (!mealRow) throw new Error(`Missing meal: ${meal}`);
   const existing=(await db.query('SELECT id,content FROM menus WHERE meal_id=$1 AND lower(trim(name))=lower(trim($2))',[mealRow.id,name])).rows;
   if (!existing.length) {
     await db.query('INSERT INTO menus (meal_id,name,content) VALUES ($1,$2,$3)',[mealRow.id,name,content]); added++;
   } else if (existing.length===1 && old!==null && (existing[0].content===old || existing[0].content===`<p>${escape(old)}</p>`)) {
     await db.query('UPDATE menus SET content=$1, updated_at=to_char(now() AT TIME ZONE \'UTC\', \'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"\') WHERE id=$2',[content,existing[0].id]); updated++;
   } else preserved++;
 }
 await db.exec(dryRun?'ROLLBACK':'COMMIT');
 console.log(`${dryRun?'Dry run (no changes)':'Demo menus ready'}: ${added} added, ${updated} original templates enriched, ${preserved} existing templates preserved. Slot menu copies unchanged.`);
} catch(error) { await db.exec('ROLLBACK').catch(()=>{}); throw error; } finally { await db.close(); }
