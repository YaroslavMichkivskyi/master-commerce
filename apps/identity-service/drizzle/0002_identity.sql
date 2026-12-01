CREATE TABLE "address" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"user_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"phone" text NOT NULL,
	"country" text NOT NULL,
	"city" text NOT NULL,
	"postal_code" text NOT NULL,
	"line1" text NOT NULL,
	"line2" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "address_full_name_length" CHECK (char_length(full_name) BETWEEN 1 AND 100),
	CONSTRAINT "address_full_name_trimmed" CHECK (full_name = btrim(full_name)),
	CONSTRAINT "address_phone_e164" CHECK (phone ~ '^\+[1-9][0-9]{6,14}$'),
	CONSTRAINT "address_country_eu" CHECK (country IN ('AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK')),
	CONSTRAINT "address_city_length" CHECK (char_length(city) BETWEEN 1 AND 100),
	CONSTRAINT "address_city_trimmed" CHECK (city = btrim(city)),
	CONSTRAINT "address_postal_code_format" CHECK (postal_code ~ '^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$'),
	CONSTRAINT "address_line1_length" CHECK (char_length(line1) BETWEEN 1 AND 200),
	CONSTRAINT "address_line1_trimmed" CHECK (line1 = btrim(line1)),
	CONSTRAINT "address_line2" CHECK (line2 IS NULL OR (char_length(line2) BETWEEN 1 AND 200 AND line2 = btrim(line2))),
	CONSTRAINT "address_deleted_not_default" CHECK (deleted_at IS NULL OR NOT is_default),
	CONSTRAINT "address_version_positive" CHECK (version > 0),
	CONSTRAINT "address_deleted_by_needs_deleted_at" CHECK (deleted_at IS NOT NULL OR deleted_by IS NULL)
);
--> statement-breakpoint
CREATE TABLE "app_user" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'customer' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "app_user_email_format" CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254 AND email LIKE '%_@_%'),
	CONSTRAINT "app_user_name_length" CHECK (char_length(name) BETWEEN 1 AND 100),
	CONSTRAINT "app_user_name_trimmed" CHECK (name = btrim(name)),
	CONSTRAINT "app_user_password_hash_argon2id" CHECK (password_hash LIKE '$argon2id$%'),
	CONSTRAINT "app_user_role" CHECK (role IN ('customer', 'admin')),
	CONSTRAINT "app_user_version_positive" CHECK (version > 0)
);
--> statement-breakpoint
CREATE TABLE "refresh_token" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"user_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "refresh_token_hash_sha256" CHECK (octet_length(token_hash) = 32),
	CONSTRAINT "refresh_token_expires_after_issue" CHECK (expires_at > issued_at),
	CONSTRAINT "refresh_token_used_after_issue" CHECK (used_at IS NULL OR used_at >= issued_at)
);
--> statement-breakpoint
ALTER TABLE "address" ADD CONSTRAINT "address_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_token" ADD CONSTRAINT "refresh_token_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "address_one_default" ON "address" USING btree ("user_id") WHERE is_default AND deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "address_user_live" ON "address" USING btree ("user_id","id") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "app_user_email_unique" ON "app_user" USING btree (email);--> statement-breakpoint
CREATE UNIQUE INDEX "refresh_token_hash_unique" ON "refresh_token" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "refresh_token_family_open" ON "refresh_token" USING btree ("family_id") WHERE revoked_at IS NULL;--> statement-breakpoint
CREATE INDEX "refresh_token_user_open" ON "refresh_token" USING btree ("user_id") WHERE revoked_at IS NULL;