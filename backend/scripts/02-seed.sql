-- Sample data. Run automatically after 01-schema.sql when the database is created.
-- After changing this file, reset the database (see 01-schema.sql).

-- Staff accounts are created here: only hikers can register themselves.
-- Passwords are never stored in plaintext: each value below is a salted scrypt
-- hash (format scrypt$<salt>$<hash>) of the sample password `password`.
INSERT INTO users (id, role, name, email, password_hash) VALUES
    (1, 'warden',   'Wanda Warden',   'warden@hut.test',   'scrypt$b579e19c0304b937e98e87377fb2fb2c$fa2f8f8a95bbe8e3dc12a0195fcffc42086343bb6685abf7fe7833eba659276b9d68dfab44c7b0818f6cc1c8fd1d0e6ef8084e9b7243076c08a056cafa640f86'),
    (2, 'employee', 'Eric Employee',  'employee@hut.test', 'scrypt$cf8193e68c0f3e29e8e57477e4e586f8$065cbda19286dc583bf8f9a370f8fe1d8ba8d5296d9eb9af7ef24c18f4fce9a9ac25af63a48bf0006c76b06a6f603d56d58f2cb1e4351ca81b9ed721d1b77d50'),
    (3, 'hiker',    'Hanna Hiker',    'hiker@hut.test',    'scrypt$df80fa39d3fb605f025f7eaf4e76049f$c49784da2563ba3a995bad42f8c7da499fc9945bcc30d1c8604488648de2d65d1e81a83957713b2a846ea752e9dac1140023ae6fafb034719ae3cc00c59da855');

-- Physical table catalog: capacity does not change between slots.
INSERT INTO dining_tables (id, label, seats) VALUES
    (1, 'T1', 2),
    (2, 'T2', 4),
    (3, 'T3', 4),
    (4, 'T4', 6),
    (5, 'T5', 8);

-- Employee-selected meal categories; they do not impose a timetable.
INSERT INTO meals (id, meal_type) VALUES
    (1, 'breakfast'),
    (2, 'lunch'),
    (3, 'aperitivo'),
    (4, 'dinner');

INSERT INTO menus (meal_id, name, content) VALUES
    (1, 'Continental', 'Bread, butter, jam, yogurt, coffee or tea'),
    (2, 'Mountain lunch', 'Polenta with cheese and a dessert'),
    (2, 'Vegetarian lunch', 'Vegetable soup and a dessert'),
    (3, 'Aperitivo', 'Local cured meats, cheese and a drink'),
    (4, 'Hut dinner', 'Pasta, main course and dessert'),
    (4, 'Vegetarian dinner', 'Pasta, vegetable main course and dessert');

-- MH-20 / issue #57: fixed catalog of popular hikes (placeholder content until
-- stakeholders provide the real list). No explicit ids, so no setval needed.
-- The only copy of the catalog: the frontend displays these rows unchanged.
-- Durations are illustrative round-trip estimates in minutes, not verified timings.
-- postgres.js also runs this statement (MH-20 block in initialiseIfEmpty), so
-- keep it a single INSERT and keep semicolons out of the text.
INSERT INTO predefined_hikes (destination, departure_location, route, passage_points, estimated_duration_min) VALUES
    ('Colle delle Traversette', 'Edelweiss Hut',
     'Start from the hut and follow the alpine trail through Pian Armoine, Pian Mait and Casermette. Reach Colle delle Traversette, enjoy the panoramic mountain views and return to the hut along the same route.',
     ARRAY['Pian Armoine', 'Pian Mait', 'Casermette'], 300),
    ('Lago Grande di Viso', 'Edelweiss Hut',
     'Start from the hut and follow the scenic path directly to Lago Grande di Viso. Enjoy the peaceful lakeside scenery before returning to the hut along the same path.',
     ARRAY[]::TEXT[], 15),
    ('Monviso summit', 'Edelweiss Hut',
     'Start from the hut and ascend towards Monviso via the Chiaretto lake, passing Viso Mozzo. Reach the summit and return to the hut. This challenging mountaineering route requires appropriate experience and equipment.',
     ARRAY['Lago Chiaretto', 'Viso Mozzo'], 540),
    ('Rifugio Quintino Sella', 'Edelweiss Hut',
     'Start from the hut and follow the alpine trail past Lago Fiorenza and Lago Chiaretto. Reach Rifugio Quintino Sella, enjoy a break surrounded by mountain scenery and return to the hut along the same route.',
     ARRAY['Lago Fiorenza', 'Lago Chiaretto'], 270);

-- Sample slots; meal_id is explicitly assigned (no inference from clock time).
INSERT INTO slots (id, meal_id, date, start_time, end_time, status) VALUES
    (1,  1, '2026-11-15', '09:00', '09:30', 'available'),
    (2,  1, '2026-11-15', '09:30', '10:00', 'available'),
    (3,  2, '2026-11-15', '12:00', '13:00', 'available'),
    (4,  2, '2026-11-15', '13:00', '14:00', 'available'),
    (5,  3, '2026-11-15', '15:30', '16:00', 'available'),
    (6,  4, '2026-11-15', '19:00', '20:00', 'available'),
    (7,  4, '2026-11-15', '20:00', '21:00', 'off'),
    (8,  1, '2026-11-16', '09:00', '09:30', 'available'),
    (9,  2, '2026-11-16', '12:00', '13:00', 'available'),
    (10, 4, '2026-11-16', '19:00', '20:00', 'available');

-- Table set of each slot: table and its seats in that slot (T1 = 2, T2/T3 = 4,
-- T4 = 6, T5 = 8). Slot 7 is off and slot 8 has no tables (zero capacity, issue #17).
INSERT INTO slot_tables (slot_id, table_id, seats) VALUES
    (1, 1, 2), (1, 2, 4),
    (2, 1, 2), (2, 2, 4), (2, 3, 4),
    (3, 1, 2), (3, 2, 4), (3, 3, 4), (3, 4, 6), (3, 5, 8),
    (4, 2, 4), (4, 3, 4), (4, 4, 6),
    (5, 1, 2), (5, 2, 4),
    (6, 1, 2), (6, 2, 4), (6, 3, 4), (6, 4, 6), (6, 5, 8),
    (7, 4, 6), (7, 5, 8),
    (9, 2, 4), (9, 4, 6),
    (10, 3, 4), (10, 4, 6), (10, 5, 8);

-- MH-10: menus served in a slot are copies of library menus (slot 3 offers two
-- lunch menus, slot 6 one dinner menu); the other slots have no menu yet.
INSERT INTO slot_menus (id, slot_id, source_menu_id, name, content, position) VALUES
    (1, 3, 2, 'Mountain lunch', 'Polenta with cheese and a dessert', 0),
    (2, 3, 3, 'Vegetarian lunch', 'Vegetable soup and a dessert', 1),
    (3, 6, 5, 'Hut dinner', 'Pasta, main course and dessert', 0);

-- The rows above use explicit ids, which do not advance the identity
-- sequences. Move each sequence past the seeded ids so the next INSERT
-- without an id does not collide.
SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT max(id) FROM users));
SELECT setval(pg_get_serial_sequence('dining_tables', 'id'), (SELECT max(id) FROM dining_tables));
SELECT setval(pg_get_serial_sequence('meals', 'id'), (SELECT max(id) FROM meals));
SELECT setval(pg_get_serial_sequence('menus', 'id'), (SELECT max(id) FROM menus));
SELECT setval(pg_get_serial_sequence('slots', 'id'), (SELECT max(id) FROM slots));
SELECT setval(pg_get_serial_sequence('slot_menus', 'id'), (SELECT max(id) FROM slot_menus));
