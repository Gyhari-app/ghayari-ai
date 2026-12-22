-- GHAYARI part-category taxonomy (structure only; no products, prices or stock).
insert into public.catalog_categories (slug, name_ar, name_en, sort_order) values
 ('engine','المحرك','Engine',10),
 ('brakes','الفرامل','Brakes',20),
 ('suspension','التعليق والتوجيه','Suspension & Steering',30),
 ('electrical','الكهرباء والإضاءة','Electrical & Lighting',40),
 ('filters','الفلاتر','Filters',50),
 ('fluids','الزيوت والسوائل','Oils & Fluids',60),
 ('cooling','التبريد والتكييف','Cooling & A/C',70),
 ('transmission','ناقل الحركة','Transmission',80),
 ('body','الهيكل والزجاج','Body & Glass',90),
 ('tires','الإطارات والجنوط','Tires & Wheels',100)
on conflict (slug) do nothing;
