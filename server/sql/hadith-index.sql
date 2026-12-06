-- Register the live canonical index in the normal hadith library.
INSERT INTO books (id, ordinal, alias, `virtual`, type, lang, shortName, shortName_en,
                   name, name_en, title, title_en, description, properties)
SELECT COALESCE(MAX(b.id),0)+1, COALESCE(MAX(b.ordinal),0)+1, 'index', 1, 'hadith', 'ar',
       'الفهرس', 'Index', 'الفهرس', 'The Hadith Index', 'فهرس الأحاديث', 'The Hadith Index',
       'The Hadith Index brings together narrations from multiple collections by subject. Each source reference appears once and links to the hadith in its original collection.

يجمع فهرس الأحاديث الروايات من كتب الحديث ويرتبها بحسب الموضوع. وترد كل إحالة مرة واحدة، مع رابط إلى موضع الحديث في كتابه الأصلي.',
       JSON_OBJECT('searchGroups', JSON_ARRAY(JSON_OBJECT('id','hadith-compilations',
         'label','Compilations','scope','hadith','ordinal',15,'memberOrdinal',100)))
FROM books b
HAVING COUNT(CASE WHEN b.alias='index' THEN 1 END)=0;
