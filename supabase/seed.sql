-- Starter menu so the app works on day one. Owners replace it in Admin > Menu.
insert into menu_items (name, description, category, price_cents, booking_types, prepaid, lead_days, sort) values
  ('Iced Latte',            'Double shot, fresh milk',               'Coffee',  1300, '{table,group}', false, 0, 10),
  ('Hot Latte',             'Double shot, fresh milk',               'Coffee',  1200, '{table,group}', false, 0, 20),
  ('Americano',             'Hot or iced',                           'Coffee',  1000, '{table,group}', false, 0, 30),
  ('Spanish Latte',         'Condensed milk, double shot',           'Coffee',  1400, '{table,group}', false, 0, 40),
  ('Matcha Latte',          'Ceremonial-grade matcha, hot or iced',  'Non-coffee', 1500, '{table,group}', false, 0, 10),
  ('Chocolate',             'Dark chocolate, hot or iced',           'Non-coffee', 1300, '{table,group}', false, 0, 20),
  ('Sparkling Yuzu',        'Yuzu, soda, mint',                      'Non-coffee', 1200, '{table,group}', false, 0, 30),
  ('Truffle Fries',         'Parmesan, truffle oil',                 'Bites',   1600, '{table,group}', false, 0, 10),
  ('Chicken Wings',         '6 pieces, house glaze',                 'Bites',   1800, '{table,group}', false, 0, 20),
  ('Burnt Cheesecake Slice','Basque style',                          'Desserts', 1500, '{table,group}', false, 0, 10),
  ('Whole Burnt Cheesecake','8 inch, from our partner cakehouse. Paid online when you book.', 'Whole cakes', 12000, '{table,group,catering}', true, 3, 10),
  ('Whole Chocolate Cake',  '8 inch, from our partner cakehouse. Paid online when you book.', 'Whole cakes', 11000, '{table,group,catering}', true, 3, 20),
  ('Coffee Bar (per pax)',  'Barista-made coffee and non-coffee, unlimited for 2 hours', 'Catering', 2500, '{catering}', false, 0, 10),
  ('Grazing Platter (10 pax)', 'Bites and pastries for ten',          'Catering', 28000, '{catering}', false, 0, 20),
  ('Dessert Table (10 pax)','Assorted slices and cookies for ten',    'Catering', 22000, '{catering}', false, 0, 30)
on conflict do nothing;
