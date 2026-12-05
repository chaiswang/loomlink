import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { localAdminMutationOriginAllowed } from "../adminAuthorization";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  if (ctx.user.localAdmin?.mustChangePassword) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "PASSWORD_CHANGE_REQUIRED",
    });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    const localMode =
      !!ctx.user?.localAdmin ||
      process.env.MARKETMATE_AUTH_PROVIDER === "username-password";
    const localAllowed =
      !!ctx.user?.localAdmin?.isSuperAdmin &&
      !ctx.user.localAdmin.mustChangePassword;
    if (!ctx.user || (localMode ? !localAllowed : ctx.user.role !== "admin")) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    if (
      localMode &&
      (!localAdminMutationOriginAllowed(ctx.req) ||
        ctx.req.get("X-LoomLink-Admin") !== "1")
    ) {
      throw new TRPCError({ code: "FORBIDDEN", message: "CSRF_REQUIRED" });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  })
);
