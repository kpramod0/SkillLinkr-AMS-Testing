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
        { error: 'STUDENT_REQUIRED', message: 'Only students can invite teammates' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { team_id, invited_student_id } = body;

    if (!team_id || !invited_student_id) {
      return NextResponse.json(
        { error: 'BAD_REQUEST', message: 'team_id and invited_student_id are required' },
        { status: 400 }
      );
    }

    const invitation = await AcademicTeamRepository.inviteMember({
      teamId: team_id,
      leaderStudentId: context.actor.externalUserId,
      inviteeStudentId: invited_student_id,
      institutionId: context.institutionId,
    });

    return NextResponse.json({ success: true, invitation }, { status: 201 });
  } catch (err: any) {
    const status = err.status || 500;
    return NextResponse.json(
      { error: err.code || 'INTERNAL_ERROR', message: err.message },
      { status }
    );
  }
}
