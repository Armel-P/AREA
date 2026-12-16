use chrono::Utc;
use diesel::{dsl::exists, prelude::*, result::Error};
use diesel_async::{AsyncPgConnection, RunQueryDsl};
use serde_json::Value;
use uuid::Uuid;

use crate::{
    schema::users,
    structs::{db::User, records::MapRecord, requests::UserInfoExt},
};

pub async fn insert_user(
    conn: &mut AsyncPgConnection,
    mail: String,
    name: String,
    password_hash: String,
) -> Result<User, Error> {
    let user = User {
        id: Uuid::new_v4(),
        admin_level: false,
        active: true,
        mail,
        name,
        password_hash,
        dashboard_map: None,
        created_at: Utc::now(),
    };

    diesel::insert_into(users::table)
        .values(&user)
        .execute(conn)
        .await?;
    Ok(user)
}

pub async fn map_update(conn: &mut AsyncPgConnection, id: Uuid, map: Value) -> Result<(), Error> {
    diesel::update(users::table.find(id))
        .set(users::dashboard_map.eq(map))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn map_get(conn: &mut AsyncPgConnection, id: Uuid) -> Result<Option<MapRecord>, Error> {
    users::table
        .find(id)
        .select(MapRecord::as_select())
        .first(conn)
        .await
        .optional()
}

pub async fn delete_user(conn: &mut AsyncPgConnection, id: Uuid) -> Result<(), Error> {
    diesel::delete(users::table.find(id)).execute(conn).await?;
    Ok(())
}

pub async fn find_user_by_id(conn: &mut AsyncPgConnection, id: Uuid) -> Result<Option<User>, Error> {
    users::table
        .find(id)
        .select(User::as_select())
        .first(conn)
        .await
        .optional()
}

pub async fn find_user_by_mail(
    conn: &mut AsyncPgConnection,
    mail: String,
) -> Result<Option<User>, Error> {
    users::table
        .filter(users::mail.eq(mail))
        .select(User::as_select())
        .first(conn)
        .await
        .optional()
}

pub async fn user_exists(conn: &mut AsyncPgConnection, id: Uuid) -> Result<bool, Error> {
    diesel::select(exists(users::table.find(id)))
        .get_result(conn)
        .await
}

pub async fn is_user_active(conn: &mut AsyncPgConnection, id: Uuid) -> Result<bool, Error> {
    users::table
        .find(id)
        .select(users::active)
        .first(conn)
        .await
}

pub async fn active_user(conn: &mut AsyncPgConnection, id: Uuid) -> Result<(), Error> {
    diesel::update(users::table.find(id))
        .set(users::active.eq(true))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn block_user(conn: &mut AsyncPgConnection, id: Uuid) -> Result<(), Error> {
    diesel::update(users::table.find(id))
        .set(users::active.eq(false))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn is_user_admin(conn: &mut AsyncPgConnection, id: Uuid) -> Result<bool, Error> {
    users::table
        .find(id)
        .select(users::admin_level)
        .first(conn)
        .await
}

pub async fn count_users(conn: &mut AsyncPgConnection) -> Result<i64, Error> {
    users::table
        .count()
        .get_result(conn)
        .await
}

pub async fn list_users(
    conn: &mut AsyncPgConnection,
    begin: i64, end: i64,
) -> Result<Vec<UserInfoExt>, Error> {
    users::table
        .order((users::created_at.desc(), users::id.asc()))
        .offset(begin)
        .limit(end - begin)
        .select(UserInfoExt::as_select())
        .load::<UserInfoExt>(conn)
        .await
}

pub async fn search_users(
    conn: &mut AsyncPgConnection,
    search: String,
    limit: i64,
) -> Result<Vec<UserInfoExt>, Error> {
    let pattern = format!("%{}%", search.trim());

    users::table
        .filter(
            users::mail.ilike(pattern.clone())
                .or(users::name.ilike(pattern))
        )
        .order((users::created_at.desc(), users::id.asc()))
        .limit(limit)
        .select(UserInfoExt::as_select())
        .load::<UserInfoExt>(conn)
        .await
}
