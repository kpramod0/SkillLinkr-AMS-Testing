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
        { error: 'STUDENT_REQUIRED', message: 'Only students can submit academic teams' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { team_id } = body;

    if (!team_id) {
      return NextResponse.json(
        { error: 'BAD_REQUEST', message: 'team_id is required' },
        { status: 400 }
      );
    }

    const updatedTeam = await AcademicTeamRepository.submitTeam({
      teamId: team_id,
      studentId: context.actor.externalUserId,
      institutionId: context.institutionId,
    });

    return NextResponse.json({ success: true, team: updatedTeam });
  } catch (err: any) {
    const status = err.status || 500;
    return NextResponse.json(
      { error: err.code || 'INTERNAL_ERROR', message: err.message },
      { status }
    );
  }
}
