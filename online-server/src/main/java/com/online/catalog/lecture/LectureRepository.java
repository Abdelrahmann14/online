package com.online.catalog.lecture;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface LectureRepository extends JpaRepository<Lecture, UUID> {

    List<Lecture> findByCourseIdOrderByCreatedAtDesc(UUID courseId);

    List<Lecture> findByCourseIdAndStatusOrderByCreatedAtDesc(UUID courseId, String status);

    long countByCourseId(UUID courseId);

    // item counts per lecture for a set of lectures: [lectureId, count]
    @Query("select i.lectureId, count(i) from LectureItem i where i.lectureId in :ids group by i.lectureId")
    List<Object[]> itemCounts(@Param("ids") List<UUID> ids);

    /** Oldest first: students see lectures in the order they were added. */
    List<Lecture> findByCourseIdAndStatusOrderByCreatedAtAsc(UUID courseId, String status);

    /** Same order, for several courses at once (course cards list their first lectures). */
    List<Lecture> findByCourseIdInAndStatusOrderByCreatedAtAsc(List<UUID> courseIds, String status);

    /** Rows of [courseId, activeLectureCount, sumOfActiveLecturePrices]. */
    @Query("select l.courseId, count(l), coalesce(sum(l.price), 0) from Lecture l where l.courseId in :ids and l.status = 'active' group by l.courseId")
    List<Object[]> activeCourseStats(@Param("ids") List<UUID> ids);

    /** Rows of [courseId, totalVideoSeconds] over active lectures. */
    @Query("""
            select l.courseId, coalesce(sum(v.durationSeconds), 0)
            from Video v, LectureItem i, Lecture l
            where v.lectureItemId = i.id and i.lectureId = l.id
              and l.courseId in :ids and l.status = 'active' and i.publishedAt is not null
            group by l.courseId""")
    List<Object[]> courseVideoSeconds(@Param("ids") List<UUID> ids);

    /** Rows of [lectureId, totalVideoSeconds]. */
    @Query("""
            select i.lectureId, coalesce(sum(v.durationSeconds), 0)
            from Video v, LectureItem i
            where v.lectureItemId = i.id and i.lectureId in :ids and i.publishedAt is not null
            group by i.lectureId""")
    List<Object[]> lectureVideoSeconds(@Param("ids") List<UUID> ids);
}
