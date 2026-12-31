import type { Request, Response, NextFunction } from 'express';
import { query } from '../config/db';
import * as R from '../utils/response';

// A teacher can read and reply only while assigned as the child's class teacher
// in the current school year and while the parent-child relationship exists.
const scope = `JOIN students s ON s.id=m.student_id AND s.status='ACTIVE' AND s.school_link_status='APPROVED'
 JOIN parent_student_links l ON l.student_id=s.id AND l.parent_user_id=CASE WHEN m.sender_id=$1 THEN m.receiver_id ELSE m.sender_id END
 JOIN teachers t ON t.user_id=$1 AND t.school_id=s.school_id AND t.status='ACTIVE'
 JOIN teacher_assignments ta ON ta.teacher_id=t.id AND ta.school_id=s.school_id AND ta.class_id=s.class_id AND ta.academic_year=s.academic_year AND ta.is_class_teacher=TRUE`;

export async function list(req: Request, res: Response, next: NextFunction) {
 try {
  const userId=req.user!.userId;
  const { rows }=await query(`SELECT DISTINCT ON (m.student_id, parent.id)
    m.student_id, parent.id AS parent_id, parent.name AS parent_name, child.name AS student_name,
    m.body AS latest_message, m.created_at AS latest_at
    FROM teacher_parent_messages m ${scope}
    JOIN users parent ON parent.id=l.parent_user_id AND parent.role='PARENT'
    JOIN users child ON child.id=s.user_id
    WHERE (m.sender_id=$1 OR m.receiver_id=$1)
    ORDER BY m.student_id,parent.id,m.created_at DESC`,[userId]);
  return R.ok(res,rows);
 } catch (error) { return next(error); }
}

export async function conversation(req: Request, res: Response, next: NextFunction) {
 try {
  const userId=req.user!.userId;
  const {rows}=await query(`SELECT DISTINCT m.id,m.student_id,m.sender_id,m.receiver_id,m.body,m.created_at,u.name AS sender_name
    FROM teacher_parent_messages m ${scope}
    JOIN users u ON u.id=m.sender_id
    WHERE (m.sender_id=$1 OR m.receiver_id=$1) AND m.student_id=$2 AND l.parent_user_id=$3
    ORDER BY m.created_at ASC,m.id ASC`,[userId,req.params.studentId,req.params.parentId]);
  if (!rows.length) return R.forbidden(res,'Conversation is not available');
  return R.ok(res,rows);
 } catch(error) { return next(error); }
}

export async function reply(req: Request, res: Response, next: NextFunction) {
 try {
  const userId=req.user!.userId;
  const {rows:[message]}=await query(`INSERT INTO teacher_parent_messages(school_id,student_id,sender_id,receiver_id,body)
    SELECT s.school_id,s.id,$1,l.parent_user_id,$4 FROM students s
    JOIN parent_student_links l ON l.student_id=s.id AND l.parent_user_id=$3
    JOIN teachers t ON t.user_id=$1 AND t.school_id=s.school_id AND t.status='ACTIVE'
    JOIN teacher_assignments ta ON ta.teacher_id=t.id AND ta.school_id=s.school_id AND ta.class_id=s.class_id AND ta.academic_year=s.academic_year AND ta.is_class_teacher=TRUE
    WHERE s.id=$2 AND s.status='ACTIVE' AND s.school_link_status='APPROVED'
      AND EXISTS(SELECT 1 FROM teacher_parent_messages prior WHERE prior.student_id=s.id AND prior.sender_id=l.parent_user_id AND prior.receiver_id=$1)
    LIMIT 1 RETURNING id,student_id,sender_id,receiver_id,body,created_at`,[userId,req.params.studentId,req.params.parentId,req.body.body]);
  if (!message) return R.forbidden(res,'Conversation is not available');
  return R.created(res,message);
 } catch(error) { return next(error); }
}
