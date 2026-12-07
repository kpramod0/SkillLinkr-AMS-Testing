import { NextRequest, NextResponse } from 'next/server';
import { requireTenantContext } from '@/lib/tenants/tenant-context';
import { AcademicTeamRepository } from '@/lib/repositories/academic-team-repository';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;

    if (context.actor.userType !== 'student' || !context.actor.externalUserId) {
      return NextResponse.json(
        { error: 'STUDENT_REQUIRED', message: 'Only students can respond to invitations' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { invitation_id, accept } = body;

    if (!invitation_id || typeof accept !== 'boolean') {
      return NextResponse.json(
        { error: 'BAD_REQUEST', message: 'invitation_id and accept (boolean) are required' },
        { status: 400 }
      );
    }

    const result = await AcademicTeamRepository.respondToInvitation({
      invitationId: invitation_id,
      studentId: context.actor.externalUserId,
      accept,
      institutionId: context.institutionId,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    const status = err.status || 500;
    return NextResponse.json(
      { error: err.code || 'INTERNAL_ERROR', message: err.message },
      { status }
    );
  }
}
