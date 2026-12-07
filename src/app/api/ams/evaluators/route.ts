import { NextRequest, NextResponse } from "next/server";
import { 
  listInstitutionEvaluators, 
  createOrLinkEvaluator 
} from "@/lib/evaluation-governance-service";
import { requireTenantContext } from "@/lib/tenants/tenant-context";

export async function GET(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request);
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(request.url);
    const clientInst = searchParams.get("institutionId") || searchParams.get("institution_id");
    if (clientInst && clientInst !== context.institutionId && !context.actor.isSuperAdmin) {
      return NextResponse.json({ 
        error: "CROSS_TENANT_ACCESS_DENIED: Supplied institutionId does not match tenant" 
      }, { status: 403 });
    }

    const search = searchParams.get("search") || undefined;
    const category = searchParams.get("category") || undefined;
    const status = searchParams.get("status") || undefined;

    const evaluators = await listInstitutionEvaluators({
      institutionId: context.institutionId,
      search,
      category,
      status
    });

    return NextResponse.json({ evaluators });
  } catch (err: any) {
    const status = err.status || 500;
    return NextResponse.json({ error: err.message || "Failed to list evaluators" }, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const clientInst = body.institutionId || body.institution_id;
    if (clientInst && clientInst !== context.institutionId && !context.actor.isSuperAdmin) {
      return NextResponse.json({ 
        error: "CROSS_TENANT_ACCESS_DENIED: Supplied institutionId does not match tenant" 
      }, { status: 403 });
    }

    const result = await createOrLinkEvaluator({
      institutionId: context.institutionId,
      name: body.name,
      email: body.email,
      institutionName: body.institutionName,
      department: body.department,
      designation: body.designation,
      category: body.category,
      expertise: body.expertise,
      actorId: context.actor.currentAuthUserId
    });

    return NextResponse.json({ evaluator: result }, { status: 201 });
  } catch (err: any) {
    const status = err.status || 500;
    return NextResponse.json({ error: err.message || "Failed to create evaluator" }, { status });
  }
}
