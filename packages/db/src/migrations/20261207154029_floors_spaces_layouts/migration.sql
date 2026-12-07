CREATE TYPE "space_kind" AS ENUM('seat', 'private_office', 'meeting_room', 'hall');--> statement-breakpoint
CREATE TYPE "space_status" AS ENUM('available', 'out_of_service');--> statement-breakpoint
CREATE TABLE "floors" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"level" smallint NOT NULL UNIQUE,
	"map_svg_key" text
);
--> statement-breakpoint
CREATE TABLE "space_layouts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"space_id" uuid NOT NULL,
	"name" text NOT NULL,
	"capacity" integer NOT NULL,
	CONSTRAINT "space_layouts_space_id_name_unique" UNIQUE("space_id","name"),
	CONSTRAINT "space_layouts_capacity_positive" CHECK ("capacity" > 0)
);
--> statement-breakpoint
CREATE TABLE "spaces" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"floor_id" uuid NOT NULL,
	"code" text NOT NULL UNIQUE,
	"kind" "space_kind" NOT NULL,
	"name" text NOT NULL,
	"capacity" integer NOT NULL,
	"area_m2" numeric(6,2),
	"hourly_price_lyd" numeric(10,2),
	"half_day_price_lyd" numeric(10,2),
	"day_price_lyd" numeric(10,2),
	"status" "space_status" DEFAULT 'available'::"space_status" NOT NULL,
	"map_x" integer,
	"map_y" integer,
	"map_w" integer,
	"map_h" integer,
	CONSTRAINT "spaces_capacity_positive" CHECK ("capacity" > 0),
	CONSTRAINT "spaces_seat_holds_one" CHECK ("kind" <> 'seat' OR "capacity" = 1),
	CONSTRAINT "spaces_area_positive" CHECK ("area_m2" IS NULL OR "area_m2" > 0),
	CONSTRAINT "spaces_prices_not_negative" CHECK (COALESCE("hourly_price_lyd", 0) >= 0 AND COALESCE("half_day_price_lyd", 0) >= 0 AND COALESCE("day_price_lyd", 0) >= 0)
);
--> statement-breakpoint
CREATE INDEX "spaces_floor_id_idx" ON "spaces" ("floor_id");--> statement-breakpoint
ALTER TABLE "space_layouts" ADD CONSTRAINT "space_layouts_space_id_spaces_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "spaces" ADD CONSTRAINT "spaces_floor_id_floors_id_fkey" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE RESTRICT;