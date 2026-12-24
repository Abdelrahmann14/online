package com.online.catalog.browse;

import com.online.catalog.browse.CatalogDtos.CatalogCourse;
import com.online.catalog.browse.CatalogDtos.CatalogCourseDetail;
import com.online.catalog.browse.CatalogDtos.CatalogLectureContent;
import com.online.catalog.browse.CatalogDtos.MyLecture;
import com.online.catalog.browse.CatalogDtos.NewLectures;
import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeDto;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Student-facing browse. Any authenticated user; content is active-only and
 *  lock state is derived from enrollment. */
@RestController
@RequestMapping("/api/catalog")
public class CatalogController {

    private final CatalogService service;
    private final NewLectureService newLectures;
    private final CatalogOfferService offers;

    public CatalogController(CatalogService service, NewLectureService newLectures, CatalogOfferService offers) {
        this.offers = offers;
        this.service = service;
        this.newLectures = newLectures;
    }

    @GetMapping("/grades")
    public List<GradeDto> grades() {
        return service.activeGrades().stream().map(CatalogController::gradeDto).toList();
    }

    /** The signed-in student's own grade courses. */
    @GetMapping("/my-courses")
    public List<CatalogCourse> myCourses(@AuthenticationPrincipal String userId) {
        return service.myCourses(UUID.fromString(userId));
    }

    @GetMapping("/grades/{gradeId}/courses")
    public List<CatalogCourse> courses(@AuthenticationPrincipal String userId, Authentication auth, @PathVariable UUID gradeId) {
        return service.coursesByGrade(UUID.fromString(userId), staff(auth), gradeId);
    }

    @GetMapping("/courses/{id}")
    public CatalogCourseDetail course(@AuthenticationPrincipal String userId, Authentication auth, @PathVariable UUID id) {
        return service.courseDetail(UUID.fromString(userId), staff(auth), id);
    }

    @GetMapping("/my-lectures")
    public List<MyLecture> myLectures(@AuthenticationPrincipal String userId) {
        return service.myLectures(UUID.fromString(userId));
    }

    /** Header bell: lectures newly released in the student's grade. */
    /** Active offers of the student's own grade, for the home page. */
    @GetMapping("/offers")
    public List<CatalogDtos.CatalogOffer> offers(@AuthenticationPrincipal String userId) {
        return offers.forStudent(UUID.fromString(userId));
    }

    @GetMapping("/new-lectures")
    public NewLectures recentLectures(@AuthenticationPrincipal String userId) {
        return newLectures.recent(UUID.fromString(userId));
    }

    @PostMapping("/new-lectures/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void readNewLectures(@AuthenticationPrincipal String userId) {
        newLectures.markAllSeen(UUID.fromString(userId));
    }

    @GetMapping("/lectures/{id}")
    public CatalogLectureContent lecture(@AuthenticationPrincipal String userId, Authentication auth, @PathVariable UUID id) {
        return service.lectureContent(UUID.fromString(userId), staff(auth), id);
    }

    /** Staff may browse every grade; students only their own. */
    private static boolean staff(Authentication auth) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "PERM_read:courses".equals(a.getAuthority()));
    }

    private static GradeDto gradeDto(Grade g) {
        return GradeDto.of(g);
    }
}
