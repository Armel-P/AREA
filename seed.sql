INSERT INTO users (
    id,
    admin_level,
    active,
    mail,
    name,
    password_hash,
    created_at
)
VALUES (
    gen_random_uuid(),
    TRUE,
    TRUE,
    :'ADMIN_MAIL',
    :'ADMIN_NAME',
    :'ADMIN_PASSWORD_HASH',
    NOW()
)
ON CONFLICT (mail) DO NOTHING;
