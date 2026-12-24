package com.online.video.feedback;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface VideoCommentRepository extends JpaRepository<VideoComment, UUID> {

    List<VideoComment> findByStudentIdAndVideoItemIdOrderByCreatedAtAsc(UUID studentId, UUID videoItemId);

    long countByStudentIdAndVideoItemId(UUID studentId, UUID videoItemId);

    /** The student's own messages in a thread (staff replies don't count toward the cap). */
    long countByStudentIdAndVideoItemIdAndFromStaffFalse(UUID studentId, UUID videoItemId);

    /** Student questions no staff member has opened yet (the admin badge). */
    long countByFromStaffFalseAndStaffReadAtIsNull();

    @Modifying
    @Query("""
            update VideoComment c set c.staffReadAt = :now
            where c.studentId = :studentId and c.videoItemId = :itemId
              and c.fromStaff = false and c.staffReadAt is null""")
    int markReadByStaff(@Param("studentId") UUID studentId, @Param("itemId") UUID itemId, @Param("now") Instant now);

    /** Staff replies this student has not opened yet (the header bell). */
    long countByStudentIdAndFromStaffTrueAndStudentReadAtIsNull(UUID studentId);

    /** A staff member who answered this student at least once (may show the student their picture). */
    boolean existsByStudentIdAndAuthorIdAndFromStaffTrue(UUID studentId, UUID authorId);

    /** Anyone who wrote in a thread (staff may show their pictures). */
    boolean existsByAuthorId(UUID authorId);

    @Modifying
    @Query("""
            update VideoComment c set c.studentReadAt = :now
            where c.studentId = :studentId and c.fromStaff = true and c.studentReadAt is null""")
    int markAllReadByStudent(@Param("studentId") UUID studentId, @Param("now") Instant now);

    @Modifying
    @Query("""
            update VideoComment c set c.studentReadAt = :now
            where c.studentId = :studentId and c.videoItemId = :itemId
              and c.fromStaff = true and c.studentReadAt is null""")
    int markReadByStudent(@Param("studentId") UUID studentId, @Param("itemId") UUID itemId, @Param("now") Instant now);
}
