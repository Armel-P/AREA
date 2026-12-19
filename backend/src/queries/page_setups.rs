use chrono::Utc;
use diesel::{prelude::*, result::Error};
use diesel_async::{AsyncPgConnection, RunQueryDsl};
use serde_json::Value;
use uuid::Uuid;

use crate::{
    schema::page_setups,
    structs::db::{PageSetup, PageSetupSummary},
};

pub async fn save_page_setup(
    conn: &mut AsyncPgConnection,
    user_id: Uuid,
    id: Option<Uuid>,
    name: String,
    config: Value,
) -> Result<PageSetup, Error> {
    let now = Utc::now();

    match id {
        Some(setup_id) => {
            diesel::update(
                page_setups::table
                    .filter(page_setups::id.eq(setup_id))
                    .filter(page_setups::user_id.eq(user_id)),
            )
            .set((
                page_setups::name.eq(name),
                page_setups::config.eq(config),
                page_setups::updated_at.eq(now),
            ))
            .returning(PageSetup::as_returning())
            .get_result(conn)
            .await
        }
        None => {
            let setup = PageSetup {
                id: Uuid::new_v4(),
                user_id,
                name,
                config,
                created_at: now,
                updated_at: now,
            };

            diesel::insert_into(page_setups::table)
                .values(&setup)
                .returning(PageSetup::as_returning())
                .get_result(conn)
                .await
        }
    }
}

/// Fetch one page setup, but only if it belongs to the authenticated user.
pub async fn get_page_setup(
    conn: &mut AsyncPgConnection,
    user_id: Uuid,
    setup_id: Uuid,
) -> Result<PageSetup, Error> {
    page_setups::table
        .filter(page_setups::id.eq(setup_id))
        .filter(page_setups::user_id.eq(user_id))
        .select(PageSetup::as_select())
        .first(conn)
        .await
}

/// List the IDs and names of all page setups belonging to a user.
pub async fn get_page_setups(
    conn: &mut AsyncPgConnection,
    user_id: Uuid,
) -> Result<Vec<PageSetupSummary>, Error> {
    page_setups::table
        .filter(page_setups::user_id.eq(user_id))
        .select(PageSetupSummary::as_select())
        .order(page_setups::name.asc())
        .load(conn)
        .await
}

/// Delete one page setup by ID, provided it belongs to the user.
/// Returns whether a row was deleted.
pub async fn delete_page_setup(
    conn: &mut AsyncPgConnection,
    user_id: Uuid,
    setup_id: Uuid,
) -> Result<bool, Error> {
    let deleted = diesel::delete(
        page_setups::table
            .filter(page_setups::id.eq(setup_id))
            .filter(page_setups::user_id.eq(user_id)),
    )
    .execute(conn)
    .await?;

    Ok(deleted > 0)
}

/// Delete every page setup belonging to a user.
/// Returns the number of deleted rows.
pub async fn delete_page_setups(
    conn: &mut AsyncPgConnection,
    user_id: Uuid,
) -> Result<usize, Error> {
    diesel::delete(page_setups::table.filter(page_setups::user_id.eq(user_id)))
        .execute(conn)
        .await
}
