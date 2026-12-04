# نظام حجز العيادات والمختبر — النسخة 6

واجهة عربية متجاوبة لحجز المواعيد وإدارة العيادة. تتطلب إعداد Supabase قبل الاستخدام.

- تعليمات التشغيل والأمان: [SUPABASE_SETUP.md](SUPABASE_SETUP.md)
- ترحيل RLS وقاعدة البيانات: `supabase/migrations/202612030001_secure_clinic.sql`
- Edge Functions: `supabase/functions/create-booking` و`supabase/functions/lab-lookup`
- إعداد بيانات الاتصال العامة: `js/config.js`

لا تضع مفتاح `service_role` أو كلمات مرور في ملفات الواجهة. اختبر أولًا في مشروع تجريبي وببيانات وهمية.
