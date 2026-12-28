package com.online.catalog.browse;

import com.online.catalog.browse.CatalogDtos.CatalogOffer;
import com.online.catalog.browse.CatalogDtos.CatalogOfferLecture;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Offers on the student home: active offers of the student's own grade, each
 * with the lectures it opens (only active lectures of active courses, so what
 * is listed is what a code really opens) and which of them the student owns.
 * An offer with nothing live in it is left out.
 */
@Service
public class CatalogOfferService {

    private final NamedParameterJdbcTemplate jdbc;

    public CatalogOfferService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private record Head(UUID id, String name, String brief, BigDecimal price, BigDecimal discount,
                        String grade, Long imageVersion, List<CatalogOfferLecture> lectures) {}

    @Transactional(readOnly = true)
    public List<CatalogOffer> forStudent(UUID userId) {
        Map<UUID, Head> byOffer = new LinkedHashMap<>();
        jdbc.query("""
                select o.id, o.name, o.brief, o.price, o.discount, g.label_ar as grade, o.image_updated_at,
                       l.id as lecture_id, l.name as lecture_name,
                       case when c.type = 'center' then 0 else l.price end as lecture_price,
                       c.id as course_id, c.name as course_name,
                       exists (select 1 from enrollment e
                               where e.user_id = me.id and e.lecture_id = l.id and e.status = 'active') as owned
                from app_user me
                join offer o on o.grade_id = me.grade_id and o.status = 'active'
                join grade g on g.id = o.grade_id
                join offer_lecture ol on ol.offer_id = o.id
                join lecture l on l.id = ol.lecture_id and l.status = 'active'
                join course c on c.id = l.course_id and c.status = 'active'
                where me.id = :uid
                order by o.created_at desc, c.created_at, l.created_at
                """, new MapSqlParameterSource("uid", userId), rs -> {
            UUID id = rs.getObject("id", UUID.class);
            Head h = byOffer.get(id);
            if (h == null) {
                java.sql.Timestamp img = rs.getTimestamp("image_updated_at");
                h = new Head(id, rs.getString("name"), rs.getString("brief"), rs.getBigDecimal("price"),
                        rs.getBigDecimal("discount"), rs.getString("grade"),
                        img == null ? null : img.toInstant().toEpochMilli(), new ArrayList<>());
                byOffer.put(id, h);
            }
            h.lectures().add(new CatalogOfferLecture(rs.getObject("lecture_id", UUID.class), rs.getString("lecture_name"),
                    rs.getBigDecimal("lecture_price"), rs.getObject("course_id", UUID.class), rs.getString("course_name"),
                    rs.getBoolean("owned")));
        });
        List<CatalogOffer> out = new ArrayList<>();
        for (Head h : byOffer.values()) {
            BigDecimal value = h.lectures().stream().map(l -> l.price() == null ? BigDecimal.ZERO : l.price())
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            long owned = h.lectures().stream().filter(CatalogOfferLecture::owned).count();
            BigDecimal discount = h.discount() == null || h.discount().signum() <= 0 ? null : h.discount().min(h.price());
            BigDecimal pay = discount == null ? h.price() : h.price().subtract(discount);
            out.add(new CatalogOffer(h.id(), h.name().strip(), h.brief(), h.grade(), h.imageVersion(), h.price(), discount, pay, value,
                    h.lectures().size(), owned, h.lectures()));
        }
        return out;
    }
}
